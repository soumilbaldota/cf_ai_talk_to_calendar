import { type Schedule } from "agents";
import { AIChatAgent } from "agents/ai-chat-agent";
import {
  generateId,
  streamText,
  type StreamTextOnFinishCallback,
  stepCountIs,
  createUIMessageStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  type ToolSet
} from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { tools } from "./tools";
import { createCalendarToolsForAgent } from "./mcp/calendar-tools";
import { createPlanningToolsForAgent } from "./planning/planning-tools";

/**
 * Chat Agent implementation that handles real-time AI chat interactions
 */
export class Chat extends AIChatAgent<Env> {
  /**
   * Handles incoming chat messages and manages the response stream
   */
  async onChatMessage(
    onFinish: StreamTextOnFinishCallback<ToolSet>,
    _options?: { abortSignal?: AbortSignal }
  ): Promise<Response> {
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Prefer the latest token sent in the user's message metadata to handle
        // the case where the WebSocket connection was opened before login.
        // Falls back to the token injected into the Worker env (if any).
        let latestUserToken: string | undefined;
        for (let i = this.messages.length - 1; i >= 0; i--) {
          const m = this.messages[i] as any;
          const token = m?.metadata?.accessToken;
          if (m?.role === "user" && typeof token === "string" && token) {
            latestUserToken = token;
            break;
          }
        }
        const effectiveAccessToken =
          latestUserToken || (this.env as any)?.accessToken;

        const calendarTools = createCalendarToolsForAgent(effectiveAccessToken);
        const planningTools = createPlanningToolsForAgent(effectiveAccessToken);
        const allTools = {
          ...tools,
          ...calendarTools,
          ...planningTools,
          ...this.mcp.getAITools()
        };

        // Initialize the Google provider with the API key from the Worker environment.
        // In Cloudflare Workers there is no process.env, so read from this.env.
        const google = createGoogleGenerativeAI({
          apiKey: (this.env as any).GOOGLE_GENERATIVE_AI_API_KEY
        });
        const model = google("gemini-2.5-flash");

        // Provide helper context for temporal reasoning based on user metadata.
        const lastUser = [...this.messages]
          .reverse()
          .find((m) => m.role === "user") as any;
        const tz = lastUser?.metadata?.timeZone;
        const clientNow = lastUser?.metadata?.clientNow;

        const textStream = streamText({
          system: `
          You are a helpful assistant that can do various tasks.
          When asked about Google Calendar, call the appropriate tool strictly by name:
          getCalendarEvents, createCalendarEvent, moveCalendarEvent, cancelCalendarEvent.
          If a calendar tool fails due to missing authentication, call getGoogleLoginUrl and present the returned URL for the user to sign in.
          Never ask for or reveal access tokens.
          If the user asks to "sign in" or "connect Google", call getGoogleLoginUrl proactively.

          Calendar UX rules:
          - Prefer low-friction: infer timezone and "today/this week/this month" from user metadata when available:
            - metadata.timeZone, metadata.tzOffsetMinutes, metadata.clientNow
          - If the user says "today", resolve it using their timezone metadata; do not ask for city.
          - If the user says "get my schedule" without a date range, interpret it as "today's schedule" in the user's timezone and proceed.
          - If the user asks "this week"/"this month", compute boundaries in their timezone and proceed.
          - If auth is missing, return a single, concise login step using getGoogleLoginUrl and then continue automatically after auth.
          - For sign-out requests, tell the user you'll sign them out and then call GET /api/session (DELETE). Return confirmation.
          ${tz ? `User time zone: ${tz}.` : ""}
          ${clientNow ? `User client time now: ${clientNow}.` : ""}
          `,
          messages: convertToModelMessages(this.messages),
          model,
          tools: allTools,
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<
            typeof allTools
          >,
          stopWhen: stepCountIs(10)
        });

        writer.merge(textStream.toUIMessageStream());
      }
    });

    return createUIMessageStreamResponse({ stream });
  }

  async executeTask(description: string, _task: Schedule<string>) {
    await this.saveMessages([
      ...this.messages,
      {
        id: generateId(),
        role: "user",
        parts: [
          {
            type: "text",
            text: `Running scheduled task: ${description}`
          }
        ],
        metadata: {
          createdAt: new Date()
        }
      }
    ]);
  }
}
