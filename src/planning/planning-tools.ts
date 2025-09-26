/**
 * Planning Tools for AI Agent Integration
 */

import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";
import { SmartTaskScheduler, type Task } from "./task-scheduler";
import { planningScenarios, type PlanningScenarioType } from "./scenarios";

/**
 * Create planning tools for the AI agent, with optional calendar integration
 */
export function createPlanningToolsForAgent(accessToken?: string | null) {
  /**
   * Create a plan for a specific scenario
   */
  const createScenarioPlan = tool({
    description:
      "Create a detailed plan for common scenarios like trips, commutes, flights, concerts, or finding time slots in schedule",
    inputSchema: z.object({
      scenario: z
        .enum([
          "tripPlanning",
          "commute",
          "flightPlanning",
          "concertPlanning",
          "scheduleOptimization"
        ])
        .describe("The planning scenario to use"),
      parameters: z.record(z.any()).describe("Scenario-specific parameters"),
      startTime: z
        .string()
        .optional()
        .describe("Preferred start time (ISO string)"),
      endTime: z
        .string()
        .optional()
        .describe("Deadline or end time (ISO string)"),
      workingHoursStart: z
        .number()
        .optional()
        .describe("Start of working hours (0-23)"),
      workingHoursEnd: z
        .number()
        .optional()
        .describe("End of working hours (0-23)"),
      travelBuffer: z
        .number()
        .optional()
        .describe("Extra minutes between location changes")
    }),
    execute: async ({
      scenario,
      parameters,
      startTime,
      endTime,
      workingHoursStart,
      workingHoursEnd,
      travelBuffer
    }) => {
      try {
        const scenarioConfig =
          planningScenarios[scenario as PlanningScenarioType];
        if (!scenarioConfig) {
          return { error: `Unknown scenario: ${scenario}` };
        }

        // Generate tasks from scenario
        const tasks = scenarioConfig.generateTasks(parameters);

        // Apply constraints
        const constraints = {
          startTime: startTime ? new Date(startTime) : undefined,
          endTime: endTime ? new Date(endTime) : undefined,
          workingHours:
            workingHoursStart !== undefined && workingHoursEnd !== undefined
              ? { start: workingHoursStart, end: workingHoursEnd }
              : undefined,
          travelBuffer: travelBuffer || 15
        };

        // Optimize schedule
        const result = SmartTaskScheduler.optimizeSchedule(tasks, constraints);

        return {
          scenario: scenarioConfig.name,
          description: scenarioConfig.description,
          totalTasks: result.schedule.length,
          totalDuration: Math.round(result.totalDuration),
          totalDurationHours: Math.round((result.totalDuration / 60) * 10) / 10,
          criticalPathTasks: result.criticalPath.length,
          warnings: result.warnings,
          schedule: result.schedule.map((task) => ({
            id: task.id,
            name: task.name,
            startTime: task.startTime.toISOString(),
            endTime: task.endTime.toISOString(),
            duration: task.duration,
            location: task.location,
            type: task.type,
            priority: task.priority,
            isCriticalPath: task.criticalPath,
            slack: task.slack,
            dependencies: task.dependencies
          }))
        };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Planning failed"
        };
      }
    }
  });

  /**
   * Analyze schedule conflicts and suggest optimizations
   */
  const analyzeScheduleConflicts = tool({
    description:
      "Analyze potential conflicts in a schedule and suggest optimizations",
    inputSchema: z.object({
      tasks: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            startTime: z.string().describe("ISO date string"),
            endTime: z.string().describe("ISO date string"),
            location: z.string().optional(),
            priority: z.number().min(1).max(10)
          })
        )
        .describe("Array of scheduled tasks to analyze"),
      newTaskRequirement: z
        .object({
          name: z.string(),
          duration: z.number().describe("Duration in minutes"),
          priority: z.number().min(1).max(10),
          preferredTimes: z
            .array(z.string())
            .optional()
            .describe("Preferred time slots (ISO strings)"),
          location: z.string().optional()
        })
        .optional()
        .describe("New task that needs to be scheduled")
    }),
    execute: async ({ tasks, newTaskRequirement }) => {
      try {
        // Convert input tasks to internal format with proper typing
        const existingTasks = tasks.map((task) => ({
          id: task.id,
          name: task.name,
          startTime: new Date(task.startTime),
          endTime: new Date(task.endTime),
          location: task.location,
          priority: task.priority
        }));

        // Sort by start time
        existingTasks.sort(
          (a, b) => a.startTime.getTime() - b.startTime.getTime()
        );

        // Find gaps and conflicts
        const gaps = [];
        const conflicts = [];

        for (let i = 0; i < existingTasks.length - 1; i++) {
          const current = existingTasks[i];
          const next = existingTasks[i + 1];

          // Check for conflicts (overlaps)
          if (current.endTime > next.startTime) {
            conflicts.push({
              task1: current.name,
              task2: next.name,
              overlapMinutes: Math.round(
                (current.endTime.getTime() - next.startTime.getTime()) /
                  (1000 * 60)
              )
            });
          }

          // Check for gaps
          const gapMinutes = Math.round(
            (next.startTime.getTime() - current.endTime.getTime()) / (1000 * 60)
          );
          if (gapMinutes > 15) {
            // Only show significant gaps
            gaps.push({
              after: current.name,
              before: next.name,
              availableMinutes: gapMinutes,
              startTime: current.endTime.toISOString(),
              endTime: next.startTime.toISOString()
            });
          }
        }

        let recommendations: string[] = [];
        let suitableGaps: typeof gaps = [];

        // Generate recommendations for conflicts
        if (conflicts.length > 0) {
          recommendations.push(
            `Found ${conflicts.length} schedule conflicts. Consider adjusting times or priorities.`
          );
        }

        // Generate recommendations for new task scheduling
        if (newTaskRequirement) {
          suitableGaps = gaps.filter(
            (gap) => gap.availableMinutes >= newTaskRequirement.duration + 10
          ); // 10 min buffer

          if (suitableGaps.length > 0) {
            recommendations.push(
              `Found ${suitableGaps.length} suitable time slots for "${newTaskRequirement.name}" (${newTaskRequirement.duration} min)`
            );
          } else {
            recommendations.push(
              `No suitable gaps found for "${newTaskRequirement.name}". Consider extending the schedule or moving existing tasks.`
            );
          }
        }

        // Travel optimization recommendations
        const locationChanges = [];
        for (let i = 0; i < existingTasks.length - 1; i++) {
          const current = existingTasks[i];
          const next = existingTasks[i + 1];
          if (
            current.location &&
            next.location &&
            current.location !== next.location
          ) {
            locationChanges.push({
              from: current.location,
              to: next.location,
              after: current.name,
              before: next.name
            });
          }
        }

        if (locationChanges.length > 0) {
          recommendations.push(
            `${locationChanges.length} location changes detected. Consider grouping tasks by location or adding travel time.`
          );
        }

        return {
          analysis: {
            totalTasks: tasks.length,
            conflicts: conflicts.length,
            availableGaps: gaps.length,
            locationChanges: locationChanges.length
          },
          conflicts,
          availableGaps: gaps,
          locationChanges,
          recommendations,
          newTaskSuggestions: newTaskRequirement ? suitableGaps : []
        };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Analysis failed"
        };
      }
    }
  });

  /**
   * Calculate critical path for a set of tasks
   */
  const calculateCriticalPath = tool({
    description:
      "Calculate the critical path and slack times for a set of interdependent tasks",
    inputSchema: z.object({
      tasks: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            duration: z.number().describe("Duration in minutes"),
            dependencies: z
              .array(z.string())
              .describe("Array of task IDs this task depends on"),
            priority: z.number().min(1).max(10)
          })
        )
        .describe("Array of tasks with dependencies")
    }),
    execute: async ({ tasks }) => {
      try {
        // Convert to internal Task format
        const taskList: Task[] = tasks.map((task) => ({
          ...task,
          deadline: undefined,
          location: undefined,
          type: "event" as const,
          metadata: {}
        }));

        // Use the smart scheduler to calculate critical path
        const result = SmartTaskScheduler.optimizeSchedule(taskList, {});

        // Calculate statistics
        const criticalTasks = result.schedule.filter(
          (task) => task.criticalPath
        );
        const totalFloat = result.schedule.reduce(
          (sum, task) => sum + (task.slack || 0),
          0
        );

        return {
          totalTasks: result.schedule.length,
          criticalPathLength: result.criticalPath.length,
          totalProjectDuration: Math.round(result.totalDuration),
          totalProjectDurationHours:
            Math.round((result.totalDuration / 60) * 10) / 10,
          totalFloat: Math.round(totalFloat),
          warnings: result.warnings,
          criticalPath: result.criticalPath,
          taskDetails: result.schedule.map((task) => ({
            id: task.id,
            name: task.name,
            startTime: task.startTime.toISOString(),
            endTime: task.endTime.toISOString(),
            duration: task.duration,
            slack: Math.round(task.slack || 0),
            isCritical: task.criticalPath,
            dependencies: task.dependencies
          })),
          insights: {
            mostCriticalTask:
              criticalTasks.length > 0 ? criticalTasks[0].name : "None",
            taskWithMostFloat: result.schedule.reduce((max, task) =>
              (task.slack || 0) > (max.slack || 0) ? task : max
            ).name,
            riskFactors: result.warnings.length
          }
        };
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "Critical path calculation failed"
        };
      }
    }
  });

  /**
   * Find optimal time slots in a schedule
   */
  const findOptimalTimeSlot = tool({
    description:
      "Find the best time slot for a new activity within an existing schedule",
    inputSchema: z.object({
      existingSchedule: z
        .array(
          z.object({
            name: z.string(),
            startTime: z.string().describe("ISO date string"),
            endTime: z.string().describe("ISO date string"),
            location: z.string().optional()
          })
        )
        .describe("Current schedule"),
      newActivity: z.object({
        name: z.string(),
        duration: z.number().describe("Duration in minutes"),
        preferredTimes: z
          .array(z.string())
          .optional()
          .describe("Preferred time slots (ISO strings)"),
        location: z.string().optional(),
        priority: z.number().min(1).max(10).default(5)
      }),
      constraints: z
        .object({
          workingHoursStart: z.number().min(0).max(23).optional(),
          workingHoursEnd: z.number().min(0).max(23).optional(),
          minimumBreak: z
            .number()
            .default(15)
            .describe("Minimum minutes between activities"),
          travelTime: z
            .number()
            .default(30)
            .describe("Minutes needed for travel between locations")
        })
        .optional()
    }),
    execute: async ({ existingSchedule, newActivity, constraints = {} }) => {
      try {
        // Convert existing schedule to internal format
        const schedule = existingSchedule
          .map((item) => ({
            ...item,
            startTime: new Date(item.startTime),
            endTime: new Date(item.endTime)
          }))
          .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

        const {
          workingHoursStart = 9,
          workingHoursEnd = 17,
          minimumBreak = 15,
          travelTime = 30
        } = constraints;

        // Use current time as the earliest possible start time
        const now = new Date();
        const currentTime = new Date(now.getTime() + 15 * 60 * 1000); // Add 15 minutes buffer from now

        // Find all possible time slots
        const possibleSlots = [];

        // Check before first event, but not before current time
        if (schedule.length > 0) {
          const firstEvent = schedule[0];
          const dayStart = new Date(firstEvent.startTime);
          dayStart.setHours(workingHoursStart, 0, 0, 0);

          // Use whichever is later: current time or working hours start
          const earliestStart =
            dayStart.getTime() < currentTime.getTime() ? currentTime : dayStart;

          if (earliestStart.getTime() < firstEvent.startTime.getTime()) {
            const availableTime = Math.round(
              (firstEvent.startTime.getTime() - earliestStart.getTime()) /
                (1000 * 60)
            );
            if (availableTime >= newActivity.duration + minimumBreak) {
              possibleSlots.push({
                startTime: earliestStart.toISOString(),
                endTime: new Date(
                  earliestStart.getTime() + newActivity.duration * 60 * 1000
                ).toISOString(),
                availableTime,
                position: "before-first",
                score: newActivity.priority * 0.8 // Slightly lower score for very early slots
              });
            }
          }
        }

        // Check gaps between events
        for (let i = 0; i < schedule.length - 1; i++) {
          const current = schedule[i];
          const next = schedule[i + 1];

          let requiredBuffer = minimumBreak;

          // Add travel time if locations differ
          if (
            newActivity.location &&
            ((current.location && current.location !== newActivity.location) ||
              (next.location && next.location !== newActivity.location))
          ) {
            requiredBuffer += travelTime;
          }

          const gapStart = current.endTime;
          const gapEnd = next.startTime;
          const availableTime = Math.round(
            (gapEnd.getTime() - gapStart.getTime()) / (1000 * 60)
          );

          if (availableTime >= newActivity.duration + requiredBuffer) {
            const activityStart = new Date(
              gapStart.getTime() + minimumBreak * 60 * 1000
            );
            const activityEnd = new Date(
              activityStart.getTime() + newActivity.duration * 60 * 1000
            );

            // Check if it fits within working hours
            const startHour = activityStart.getHours();
            const endHour = activityEnd.getHours();

            if (startHour >= workingHoursStart && endHour <= workingHoursEnd) {
              let score = newActivity.priority;

              // Bonus for preferred times
              if (newActivity.preferredTimes) {
                for (const preferredTime of newActivity.preferredTimes) {
                  const preferred = new Date(preferredTime);
                  const timeDiff =
                    Math.abs(activityStart.getTime() - preferred.getTime()) /
                    (1000 * 60 * 60);
                  if (timeDiff < 2) {
                    // Within 2 hours
                    score += 2;
                    break;
                  }
                }
              }

              possibleSlots.push({
                startTime: activityStart.toISOString(),
                endTime: activityEnd.toISOString(),
                availableTime: availableTime - requiredBuffer,
                position: `between-${i}-${i + 1}`,
                score,
                bufferBefore: minimumBreak,
                bufferAfter: Math.round(
                  (gapEnd.getTime() - activityEnd.getTime()) / (1000 * 60)
                )
              });
            }
          }
        }

        // Check after last event, but not before current time
        if (schedule.length > 0) {
          const lastEvent = schedule[schedule.length - 1];
          const dayEnd = new Date(lastEvent.endTime);
          dayEnd.setHours(workingHoursEnd, 0, 0, 0);

          let activityStart = new Date(
            lastEvent.endTime.getTime() + minimumBreak * 60 * 1000
          );

          // Make sure we don't schedule in the past
          if (activityStart.getTime() < currentTime.getTime()) {
            activityStart = new Date(currentTime);
          }

          const activityEnd = new Date(
            activityStart.getTime() + newActivity.duration * 60 * 1000
          );

          if (activityEnd <= dayEnd) {
            possibleSlots.push({
              startTime: activityStart.toISOString(),
              endTime: activityEnd.toISOString(),
              availableTime: Math.round(
                (dayEnd.getTime() - activityStart.getTime()) / (1000 * 60)
              ),
              position: "after-last",
              score: newActivity.priority * 0.9 // Slightly lower score for end-of-day slots
            });
          }
        }

        // Sort by score (descending)
        possibleSlots.sort((a, b) => b.score - a.score);

        const bestSlot = possibleSlots[0];
        const alternatives = possibleSlots.slice(1, 4); // Top 3 alternatives

        return {
          found: possibleSlots.length > 0,
          totalOptions: possibleSlots.length,
          bestOption: bestSlot
            ? {
                ...bestSlot,
                confidence: Math.min(10, Math.round(bestSlot.score * 2))
              }
            : null,
          alternatives: alternatives.map((slot) => ({
            ...slot,
            confidence: Math.min(10, Math.round(slot.score * 2))
          })),
          recommendations: [
            bestSlot
              ? `Best time slot: ${new Date(bestSlot.startTime).toLocaleTimeString()} - ${new Date(bestSlot.endTime).toLocaleTimeString()}`
              : "No suitable time slots found",
            possibleSlots.length > 1
              ? `${possibleSlots.length - 1} alternative time slots available`
              : "No alternatives available",
            newActivity.preferredTimes
              ? "Preference matching attempted"
              : "Consider specifying preferred times for better optimization"
          ]
        };
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "Time slot optimization failed"
        };
      }
    }
  });

  /**
   * Add a completed plan to user's calendar (with automatic token injection)
   */
  const addPlanToCalendar = tool({
    description:
      "Add a completed plan with all its tasks to the user's calendar. Should be offered after successfully creating a plan.",
    inputSchema: z.object({
      planTitle: z
        .string()
        .describe(
          "Overall title for the plan (e.g., 'Trip from Harlem to Queens')"
        ),
      tasks: z.array(
        z.object({
          name: z.string(),
          startTime: z.string().describe("ISO date string"),
          endTime: z.string().describe("ISO date string"),
          location: z.string().optional(),
          description: z.string().optional(),
          critical: z
            .boolean()
            .optional()
            .describe("Whether this is on the critical path")
        })
      ),
      location: z.string().optional().describe("Primary location for the plan"),
      notes: z
        .string()
        .optional()
        .describe("Additional notes or warnings about the plan"),
      calendarId: z
        .string()
        .optional()
        .describe("Calendar ID to add events to (defaults to primary)")
    }),
    execute: async ({ planTitle, tasks, location, notes, calendarId }) => {
      if (!accessToken) {
        return {
          success: false,
          error:
            "You're not signed in to Google yet. Please click 'Sign in with Google' or visit /auth/google/start to connect.",
          requiresAuth: true
        };
      }

      try {
        const { createEvent } = await import("../lib/googleCalendar");

        const createdEvents: Array<{
          id: string;
          name: string;
          startTime: string;
          endTime: string;
          calendarLink?: string;
        }> = [];
        const errors: string[] = [];

        for (const task of tasks) {
          try {
            const event = await createEvent({
              accessToken,
              calendarId: calendarId || "primary",
              event: {
                summary: task.name,
                description:
                  `${task.description || ""}\n\n${task.critical ? "🔥 Critical Path Task" : ""}\n\nPart of: ${planTitle}${notes ? `\n\nNotes: ${notes}` : ""}`.trim(),
                location: task.location || location,
                start: {
                  dateTime: task.startTime,
                  timeZone: "America/New_York"
                },
                end: {
                  dateTime: task.endTime,
                  timeZone: "America/New_York"
                }
              }
            });

            createdEvents.push({
              id: event.id,
              name: task.name,
              startTime: task.startTime,
              endTime: task.endTime,
              calendarLink: event.htmlLink
            });
          } catch (error) {
            errors.push(
              `Failed to create "${task.name}": ${error instanceof Error ? error.message : "Unknown error"}`
            );
          }
        }

        if (createdEvents.length === 0 && errors.length > 0) {
          return {
            success: false,
            error: `Failed to create any calendar events: ${errors.join(", ")}`
          };
        }

        return {
          success: true,
          message: `Successfully added ${createdEvents.length} events for "${planTitle}" to your calendar`,
          eventsCreated: createdEvents.length,
          events: createdEvents,
          errors: errors.length > 0 ? errors : undefined,
          totalDuration: `${Math.round((new Date(tasks[tasks.length - 1].endTime).getTime() - new Date(tasks[0].startTime).getTime()) / (1000 * 60))} minutes`
        };
      } catch (error) {
        return {
          success: false,
          error: `Failed to create calendar events: ${error instanceof Error ? error.message : "Unknown error"}`
        };
      }
    }
  });

  return {
    createScenarioPlan,
    analyzeScheduleConflicts,
    calculateCriticalPath,
    findOptimalTimeSlot,
    addPlanToCalendar
  } satisfies ToolSet;
}

// Export basic planning tools without calendar integration for backwards compatibility
export const planningTools = createPlanningToolsForAgent();
