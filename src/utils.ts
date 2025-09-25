
import type {
  UIMessage,
  CoreMessage,
} from "ai";
import { isToolUIPart } from "ai";

// ---------------------------------------------
// Types & Helpers
// ---------------------------------------------

export interface ToolContext {
  messages: CoreMessage[];
  toolCallId: string;
}

// ---------------------------------------------
// Core: Cleanup Messages
// ---------------------------------------------

/**
 * Removes incomplete tool call parts from messages before
 * sending to the API. This prevents API errors from
 * interrupted or unconfirmed tool executions.
 */
export function cleanupMessages(messages: UIMessage[]): UIMessage[] {
  return messages.map((message) => {
    if (!message.parts) return message;
    return {
      ...message,
      parts: message.parts.filter((part) => {
        if (!isToolUIPart(part)) return true;

        // Remove tool calls that are still streaming or awaiting input
        return (
          part.state !== "input-streaming" &&
          !(part.state === "input-available" && !part.output && !part.errorText)
        );
      }),
    };
  });
}
