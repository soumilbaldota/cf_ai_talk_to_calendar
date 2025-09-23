/**
 * Tool definitions for the AI chat agent
 * Tools can either require human confirmation or execute automatically
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";

import { listEvents, createEvent as gcCreateEvent, updateEvent, deleteEvent } from "./lib/googleCalendar";

import type { Chat } from "./server";
import { getCurrentAgent } from "agents";
import { scheduleSchema } from "agents/schedule";

/**
 * Weather information tool that requires human confirmation
 * When invoked, this will present a confirmation dialog to the user
 */
const getWeatherInformation = tool({
  description: "show the weather in a given city to the user",
  inputSchema: z.object({ city: z.string() })
  // Omitting execute function makes this tool require human confirmation
});

/**
 * Local time tool that executes automatically
 * Since it includes an execute function, it will run without user confirmation
 * This is suitable for low-risk operations that don't need oversight
 */
const getLocalTime = tool({
  description: "get the local time for a specified location",
  inputSchema: z.object({ location: z.string() }),
  execute: async ({ location }) => {
    console.log(`Getting local time for ${location}`);
    return "10am";
  }
});

const scheduleTask = tool({
  description: "A tool to schedule a task to be executed at a later time",
  inputSchema: scheduleSchema,
  execute: async ({ when, description }) => {
    // we can now read the agent context from the ALS store
    const { agent } = getCurrentAgent<Chat>();

    function throwError(msg: string): string {
      throw new Error(msg);
    }
    if (when.type === "no-schedule") {
      return "Not a valid schedule input";
    }
    const input =
      when.type === "scheduled"
        ? when.date // scheduled
        : when.type === "delayed"
          ? when.delayInSeconds // delayed
          : when.type === "cron"
            ? when.cron // cron
            : throwError("not a valid schedule input");
    try {
      agent!.schedule(input!, "executeTask", description);
    } catch (error) {
      console.error("error scheduling task", error);
      return `Error scheduling task: ${error}`;
    }
    return `Task scheduled for type "${when.type}" : ${input}`;
  }
});

/* ---------------- Google Calendar Tools ---------------- */

const getCalendarEvents = tool({
  description: "List events from the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string().describe("OAuth2 access token for Google APIs"),
    calendarId: z.string().optional(),
    timeMin: z.string().optional(),
    timeMax: z.string().optional(),
    maxResults: z.number().optional()
  }),
  execute: listEvents
});

const createCalendarEvent = tool({
  description: "Create an event in the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string(),
    calendarId: z.string().optional(),
    summary: z.string().optional(),
    description: z.string().optional(),
    start: z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() }),
    end: z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() })
  }),
  execute: async ({ accessToken, calendarId, summary, description, start, end }) => {
    let token = accessToken;
    if (!token) {
      try {
        const { agent } = getCurrentAgent<Chat>();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const msgs = (agent as any)?.messages as any[] | undefined;
        if (msgs) {
          for (const m of msgs) {
            const body = m?.metadata?.body;
            if (body && typeof body === "object" && body.accessToken) {
              token = body.accessToken;
              break;
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }
    if (!token) throw new Error("No access token available for Google Calendar tools");
    const ev = await gcCreateEvent({ accessToken: token, calendarId, event: { summary, description, start, end } });
    return ev;
  }
});

const moveCalendarEvent = tool({
  description: "Move (update) an event's time in the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string(),
    calendarId: z.string().optional(),
    eventId: z.string(),
    newStart: z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() }),
    newEnd: z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() })
  }),
  execute: async ({ accessToken, calendarId, eventId, newStart, newEnd }) => {
    let token = accessToken;
    if (!token) {
      try {
        const { agent } = getCurrentAgent<Chat>();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const msgs = (agent as any)?.messages as any[] | undefined;
        if (msgs) {
          for (const m of msgs) {
            const body = m?.metadata?.body;
            if (body && typeof body === "object" && body.accessToken) {
              token = body.accessToken;
              break;
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }
    if (!token) throw new Error("No access token available for Google Calendar tools");
    const patched = await updateEvent({ accessToken: token, calendarId, eventId, patch: { start: newStart, end: newEnd } });
    return patched;
  }
});

const cancelCalendarEvent = tool({
  description: "Cancel (delete) an event from the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({ accessToken: z.string(), calendarId: z.string().optional(), eventId: z.string() }),
  execute: async ({ accessToken, calendarId, eventId }) => {
    let token = accessToken;
    if (!token) {
      try {
        const { agent } = getCurrentAgent<Chat>();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const msgs = (agent as any)?.messages as any[] | undefined;
        if (msgs) {
          for (const m of msgs) {
            const body = m?.metadata?.body;
            if (body && typeof body === "object" && body.accessToken) {
              token = body.accessToken;
              break;
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }
    if (!token) throw new Error("No access token available for Google Calendar tools");
    await deleteEvent({ accessToken: token, calendarId, eventId });
    return `Event ${eventId} deleted`;
  }
});

/**
 * Tool to list all scheduled tasks
 * This executes automatically without requiring human confirmation
 */
const getScheduledTasks = tool({
  description: "List all tasks that have been scheduled",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();

    try {
      const tasks = agent!.getSchedules();
      if (!tasks || tasks.length === 0) {
        return "No scheduled tasks found.";
      }
      return tasks;
    } catch (error) {
      console.error("Error listing scheduled tasks", error);
      return `Error listing scheduled tasks: ${error}`;
    }
  }
});

/**
 * Tool to cancel a scheduled task by its ID
 * This executes automatically without requiring human confirmation
 */
const cancelScheduledTask = tool({
  description: "Cancel a scheduled task using its ID",
  inputSchema: z.object({
    taskId: z.string().describe("The ID of the task to cancel")
  }),
  execute: async ({ taskId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      await agent!.cancelSchedule(taskId);
      return `Task ${taskId} has been successfully canceled.`;
    } catch (error) {
      console.error("Error canceling scheduled task", error);
      return `Error canceling task ${taskId}: ${error}`;
    }
  }
});

/**
 * Export all available tools
 * These will be provided to the AI model to describe available capabilities
 */
export const tools = {
  getWeatherInformation,
  getLocalTime,
  scheduleTask,
  // Google Calendar tools
  getCalendarEvents,
  createCalendarEvent,
  moveCalendarEvent,
  cancelCalendarEvent,
  getScheduledTasks,
  cancelScheduledTask
} satisfies ToolSet;

/**
 * Implementation of confirmation-required tools
 * This object contains the actual logic for tools that need human approval
 * Each function here corresponds to a tool above that doesn't have an execute function
 */
export const executions = {
  getWeatherInformation: async ({ city }: { city: string }) => {
    console.log(`Getting weather information for ${city}`);
    return `The weather in ${city} is sunny`;
  }
};

