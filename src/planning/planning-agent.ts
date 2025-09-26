/**
 * Planning Agent - Orchestrates and plans various scenarios using task scheduling algorithms
 */

import { Agent, type Connection } from "agents";
import {
  SmartTaskScheduler,
  type Task,
  type ScheduledTask
} from "./task-scheduler";
import { planningScenarios, type PlanningScenarioType } from "./scenarios";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, streamText } from "ai";

interface PlanningRequest {
  scenario: PlanningScenarioType | "custom";
  parameters: Record<string, any>;
  constraints?: {
    startTime?: Date;
    endTime?: Date;
    workingHours?: { start: number; end: number };
    breaks?: { start: number; end: number; duration: number }[];
    travelBuffer?: number;
  };
  existingSchedule?: ScheduledTask[];
}

interface PlanningResponse {
  scenario: string;
  schedule: ScheduledTask[];
  criticalPath: string[];
  totalDuration: number;
  warnings: string[];
  summary: string;
  recommendations: string[];
}

interface PlanningState {
  currentPlans: Map<string, PlanningResponse>;
  planningHistory: PlanningResponse[];
  preferences: {
    defaultWorkingHours?: { start: number; end: number };
    defaultTravelBuffer?: number;
    preferredTransportModes?: string[];
  };
}

export class PlanningAgent extends Agent<Env, PlanningState> {
  private ai: ReturnType<typeof createGoogleGenerativeAI>;

  constructor(ctx: any, env: Env) {
    super(ctx, env);

    this.ai = createGoogleGenerativeAI({
      apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY
    });

    // Initialize default state
    if (!this.state) {
      this.setState({
        currentPlans: new Map(),
        planningHistory: [],
        preferences: {
          defaultWorkingHours: { start: 9, end: 17 },
          defaultTravelBuffer: 15,
          preferredTransportModes: ["public", "walking"]
        }
      });
    }
  }

  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === "/plan" && request.method === "POST") {
        const planningRequest: PlanningRequest = await request.json();
        const result = await this.createPlan(planningRequest);
        return Response.json(result);
      }

      if (path === "/scenarios" && request.method === "GET") {
        return Response.json({
          scenarios: Object.entries(planningScenarios).map(
            ([key, scenario]) => ({
              id: key,
              name: scenario.name,
              description: scenario.description
            })
          )
        });
      }

      if (path === "/plans" && request.method === "GET") {
        return Response.json({
          currentPlans: Array.from(this.state.currentPlans.values()),
          history: this.state.planningHistory
        });
      }

      if (path === "/optimize" && request.method === "POST") {
        const requestBody = (await request.json()) as {
          planId: string;
          newConstraints: any;
        };
        const { planId, newConstraints } = requestBody;
        const result = await this.optimizeExistingPlan(planId, newConstraints);
        return Response.json(result);
      }

      if (path === "/chat" && request.method === "POST") {
        const requestBody = (await request.json()) as { message: string };
        const { message } = requestBody;
        return this.handleChatRequest(message);
      }

      return Response.json({ error: "Not found" }, { status: 404 });
    } catch (error) {
      console.error("Planning agent error:", error);
      return Response.json(
        {
          error: error instanceof Error ? error.message : "Unknown error"
        },
        { status: 500 }
      );
    }
  }

  async onConnect(connection: Connection): Promise<void> {
    console.log("Planning agent connection established");
    connection.accept();

    // Send welcome message
    connection.send(
      JSON.stringify({
        type: "welcome",
        message:
          "Planning Agent connected. I can help you plan trips, schedules, and optimize your time.",
        availableScenarios: Object.keys(planningScenarios)
      })
    );
  }

  async onMessage(connection: Connection, message: string): Promise<void> {
    try {
      const data = JSON.parse(message);

      if (data.type === "planRequest") {
        const result = await this.createPlan(data.request);
        connection.send(
          JSON.stringify({
            type: "planResponse",
            result
          })
        );
      } else if (data.type === "chatMessage") {
        const response = await this.handleChatMessage(data.message);
        connection.send(
          JSON.stringify({
            type: "chatResponse",
            message: response
          })
        );
      } else if (data.type === "optimizeRequest") {
        const result = await this.optimizeExistingPlan(
          data.planId,
          data.constraints
        );
        connection.send(
          JSON.stringify({
            type: "optimizeResponse",
            result
          })
        );
      }
    } catch (error) {
      connection.send(
        JSON.stringify({
          type: "error",
          message: error instanceof Error ? error.message : "Unknown error"
        })
      );
    }
  }

  /**
   * Create a new plan based on the request
   */
  async createPlan(request: PlanningRequest): Promise<PlanningResponse> {
    let tasks: Task[];

    if (request.scenario === "custom") {
      // Use AI to generate custom tasks
      tasks = await this.generateCustomTasks(request.parameters);
    } else {
      // Use predefined scenario
      const scenario = planningScenarios[request.scenario];
      if (!scenario) {
        throw new Error(`Unknown scenario: ${request.scenario}`);
      }
      tasks = scenario.generateTasks(request.parameters);
    }

    // Apply user preferences to constraints
    const constraints = {
      ...this.state.preferences,
      ...request.constraints,
      workingHours:
        request.constraints?.workingHours ||
        this.state.preferences.defaultWorkingHours,
      travelBuffer:
        request.constraints?.travelBuffer ||
        this.state.preferences.defaultTravelBuffer
    };

    // Generate schedule using smart scheduler
    const schedulingResult = SmartTaskScheduler.optimizeSchedule(
      tasks,
      constraints
    );

    // Generate AI summary and recommendations
    const { summary, recommendations } = await this.generateAISummary(
      request,
      schedulingResult.schedule,
      schedulingResult.warnings
    );

    const planningResponse: PlanningResponse = {
      scenario: request.scenario,
      schedule: schedulingResult.schedule,
      criticalPath: schedulingResult.criticalPath,
      totalDuration: schedulingResult.totalDuration,
      warnings: schedulingResult.warnings,
      summary,
      recommendations
    };

    // Store the plan
    const planId = crypto.randomUUID();
    this.setState({
      ...this.state,
      currentPlans: new Map(this.state.currentPlans).set(
        planId,
        planningResponse
      ),
      planningHistory: [...this.state.planningHistory, planningResponse]
    });

    return planningResponse;
  }

  /**
   * Optimize an existing plan with new constraints
   */
  async optimizeExistingPlan(
    planId: string,
    newConstraints: any
  ): Promise<PlanningResponse> {
    const existingPlan = this.state.currentPlans.get(planId);
    if (!existingPlan) {
      throw new Error("Plan not found");
    }

    // Extract tasks from existing schedule
    const tasks: Task[] = existingPlan.schedule.map((scheduledTask) => ({
      id: scheduledTask.id,
      name: scheduledTask.name,
      duration: scheduledTask.duration,
      dependencies: scheduledTask.dependencies,
      priority: scheduledTask.priority,
      deadline: scheduledTask.deadline,
      location: scheduledTask.location,
      type: scheduledTask.type,
      metadata: scheduledTask.metadata
    }));

    // Re-optimize with new constraints
    const constraints = {
      ...this.state.preferences,
      ...newConstraints
    };

    const schedulingResult = SmartTaskScheduler.optimizeSchedule(
      tasks,
      constraints
    );

    // Generate new AI summary
    const { summary, recommendations } = await this.generateAISummary(
      { scenario: existingPlan.scenario as any, parameters: {}, constraints },
      schedulingResult.schedule,
      schedulingResult.warnings
    );

    const optimizedPlan: PlanningResponse = {
      ...existingPlan,
      schedule: schedulingResult.schedule,
      criticalPath: schedulingResult.criticalPath,
      totalDuration: schedulingResult.totalDuration,
      warnings: schedulingResult.warnings,
      summary,
      recommendations
    };

    // Update stored plan
    this.setState({
      ...this.state,
      currentPlans: new Map(this.state.currentPlans).set(planId, optimizedPlan)
    });

    return optimizedPlan;
  }

  /**
   * Handle chat requests for natural language planning
   */
  async handleChatRequest(message: string): Promise<Response> {
    const self = this; // Capture this context

    const stream = new ReadableStream({
      async start(controller) {
        try {
          const result = await streamText({
            model: self.ai("gemini-1.5-pro"),
            messages: [
              {
                role: "system",
                content: `You are a planning assistant agent. You help users plan their schedules, trips, and activities. 
                
                Available planning scenarios:
                - Trip planning (e.g., Queens to Weehawken)
                - College commute planning
                - Flight planning
                - Concert/event planning  
                - Schedule optimization for finding time slots
                
                You can:
                1. Understand user requests and map them to appropriate scenarios
                2. Extract parameters from natural language
                3. Suggest optimizations and alternatives
                4. Explain critical paths and time dependencies
                
                Current user preferences: ${JSON.stringify(self.state.preferences)}`
              },
              {
                role: "user",
                content: message
              }
            ],
            temperature: 0.7
          });

          for await (const chunk of result.textStream) {
            controller.enqueue(new TextEncoder().encode(chunk));
          }

          controller.close();
        } catch (error) {
          controller.error(error);
        }
      }
    });

    return new Response(stream, {
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }

  /**
   * Handle WebSocket chat messages
   */
  async handleChatMessage(message: string): Promise<string> {
    try {
      const result = await generateText({
        model: this.ai("gemini-1.5-pro"),
        messages: [
          {
            role: "system",
            content: `You are a planning assistant. Help the user with scheduling and planning tasks.
            
            Available scenarios: ${Object.keys(planningScenarios).join(", ")}
            
            Parse their request and suggest appropriate planning actions. Be concise and helpful.`
          },
          {
            role: "user",
            content: message
          }
        ],
        temperature: 0.7
      });

      return result.text;
    } catch (error) {
      return `Sorry, I encountered an error: ${error instanceof Error ? error.message : "Unknown error"}`;
    }
  }

  /**
   * Generate custom tasks using AI for unstructured requests
   */
  async generateCustomTasks(parameters: any): Promise<Task[]> {
    const prompt = `Generate a list of tasks for the following request: ${JSON.stringify(parameters)}
    
    Return a JSON array of tasks with this structure:
    {
      "id": "unique-id",
      "name": "task name", 
      "duration": number (in minutes),
      "dependencies": ["task-id-1", "task-id-2"],
      "priority": number (1-10),
      "location": "optional location",
      "type": "travel|event|meeting|personal|preparation",
      "metadata": {}
    }
    
    Consider realistic timing, dependencies, and prioritization.`;

    try {
      const result = await generateText({
        model: this.ai("gemini-1.5-pro"),
        prompt,
        temperature: 0.3
      });

      const tasks = JSON.parse(result.text);
      return Array.isArray(tasks) ? tasks : [];
    } catch (error) {
      console.error("Error generating custom tasks:", error);
      // Return a basic fallback task
      return [
        {
          id: "custom-task",
          name: "Custom planning task",
          duration: 60,
          dependencies: [],
          priority: 5,
          type: "personal",
          metadata: parameters
        }
      ];
    }
  }

  /**
   * Generate AI-powered summary and recommendations
   */
  async generateAISummary(
    request: PlanningRequest,
    schedule: ScheduledTask[],
    warnings: string[]
  ): Promise<{ summary: string; recommendations: string[] }> {
    const scheduleText = schedule
      .map(
        (task) =>
          `${task.startTime.toLocaleTimeString()} - ${task.endTime.toLocaleTimeString()}: ${task.name}${task.location ? ` (${task.location})` : ""}`
      )
      .join("\n");

    const prompt = `Analyze this planning scenario and schedule:

    Scenario: ${request.scenario}
    Parameters: ${JSON.stringify(request.parameters)}
    
    Schedule:
    ${scheduleText}
    
    Warnings: ${warnings.join("; ")}
    
    Provide:
    1. A brief summary of the plan
    2. 3-5 specific recommendations for optimization or improvements
    
    Format as JSON: {"summary": "...", "recommendations": ["...", "..."]}`;

    try {
      const result = await generateText({
        model: this.ai("gemini-1.5-pro"),
        prompt,
        temperature: 0.4
      });

      const parsed = JSON.parse(result.text);
      return {
        summary: parsed.summary || "Plan generated successfully",
        recommendations: parsed.recommendations || []
      };
    } catch (error) {
      console.error("Error generating AI summary:", error);
      return {
        summary: `Generated ${schedule.length} tasks with total duration of ${Math.round(schedule.reduce((sum, task) => sum + task.duration, 0) / 60)} hours`,
        recommendations: []
      };
    }
  }
}
