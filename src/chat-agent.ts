
import { type Schedule } from "agents";
import { getSchedulePrompt } from "agents/schedule";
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
import { google } from "@ai-sdk/google";
import { processToolCalls, cleanupMessages } from "./utils";
import { tools, executions } from "./tools";
import { deleteEvent, listEvents, updateEvent } from "./lib/googleCalendar";
import { extractSessionId, getAccessTokenForSession } from "./routes";
const model = google("gemini-2.5-flash");

/**
 * Chat Agent implementation that handles real-time AI chat interactions
 */
export class Chat extends AIChatAgent<Env> {
  currentRequest: Request | null = null;
  onRequest(request: Request): Promise<Response> {
    this.currentRequest = request;
    return super.onRequest(request);
  }


  /**
   * Handles incoming chat messages and manages the response stream
   */
  async onChatMessage(
    onFinish: StreamTextOnFinishCallback<ToolSet>,
    _options?: { abortSignal?: AbortSignal }
  ): Promise<Response> {
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Clean up incomplete tool calls to prevent API errors
        const cleanedMessages = cleanupMessages(this.messages);
        const sessionId = extractSessionId(this.currentRequest!)!;
        const accessToken = await getAccessTokenForSession(this.env, sessionId);
        console.log(accessToken)
        // Create tools with injected access token
        const allTools = {
          ...tools,
          ...this.mcp.getAITools(),
          // Wrap calendar tools to inject the access token
          getCalendarEvents: {
            ...tools.getCalendarEvents,
            description: tools.getCalendarEvents?.description,
            inputSchema: tools.getCalendarEvents?.inputSchema,
            execute: async (params: Parameters<typeof listEvents>[0]) => {
              return listEvents({ ...params, accessToken: accessToken! });
            }
          },
          createCalendarEvent: {
            ...tools.createCalendarEvent,
            description: tools.createCalendarEvent?.description,
            inputSchema: tools.createCalendarEvent?.inputSchema,
            execute: async (params: Parameters<typeof gcCreateEvent>[0]) => {
              return gcCreateEvent({ ...params, accessToken: accessToken });
            }
          },
          moveCalendarEvent: {
            ...tools.moveCalendarEvent,
            description: tools.moveCalendarEvent?.description,
            inputSchema: tools.moveCalendarEvent?.inputSchema,
            execute: async (params: Parameters<typeof updateEvent>[0]) => {
              return updateEvent({ ...params, accessToken: accessToken! });
            }
          },
          cancelCalendarEvent: {
            ...tools.cancelCalendarEvent,
            description: tools.cancelCalendarEvent?.description,
            inputSchema: tools.cancelCalendarEvent?.inputSchema,
            execute: async (params: Parameters<typeof deleteEvent>[0]) => {
              return deleteEvent({ ...params, accessToken: accessToken! });
            }
          }
        };

        // Process any pending tool calls from previous messages
        const processedMessages = await processToolCalls({
          messages: cleanedMessages,
          dataStream: writer,
          tools: allTools,
          executions
        });

        const textStream = streamText({
          system: `You are a helpful assistant that can do various tasks. instead call the appropriate calendar tool (getCalendarEvents, createCalendarEvent, moveCalendarEvent, cancelCalendarEvent). If a tool requires confirmation, present a short confirmation prompt but do not request the raw access token. Be mindful of privacy and only access calendar data when necessary.

          ${getSchedulePrompt({ date: new Date() })}

          If the user asks to schedule a task, use the schedule tool to schedule the task.
          `,
          messages: convertToModelMessages(processedMessages),
          model,
          tools: allTools,
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<typeof allTools>,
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

function gcCreateEvent(arg0: any) {
    throw new Error("Function not implemented.");
}
