import { useState } from "react";
import type { ToolUIPart } from "ai";
import { Robot, CaretDown } from "@phosphor-icons/react";
import { Button } from "@/components/button/Button";
import { Card } from "@/components/card/Card";
import { APPROVAL } from "@/shared";

interface ToolResultWithContent {
  content: Array<{ type: string; text: string }>;
}

function isToolResultWithContent(
  result: unknown
): result is ToolResultWithContent {
  return (
    typeof result === "object" &&
    result !== null &&
    "content" in result &&
    Array.isArray((result as ToolResultWithContent).content)
  );
}

interface ToolInvocationCardProps {
  toolUIPart: ToolUIPart;
  toolCallId: string;
  needsConfirmation: boolean;
  onSubmit: ({
    toolCallId,
    result
  }: {
    toolCallId: string;
    result: string;
  }) => void;
  addToolResult: (toolCallId: string, result: string) => void;
}

export function ToolInvocationCard({
  toolUIPart,
  toolCallId,
  needsConfirmation,
  onSubmit
  // addToolResult
}: ToolInvocationCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const friendlyTitle = (() => {
    const name = toolUIPart.type.replace("tool-", "");
    switch (name) {
      case "getCalendarEvents":
        return "Checking your calendar";
      case "createCalendarEvent":
        return "Creating event";
      case "moveCalendarEvent":
        return "Rescheduling event";
      case "cancelCalendarEvent":
        return "Cancelling event";
      case "getGoogleLoginUrl":
        return "Connect Google";
      default:
        return name;
    }
  })();

  // Special rendering for the login tool to authenticate within chat
  const isLoginTool = toolUIPart.type === "tool-getGoogleLoginUrl";
  const loginUrl =
    isLoginTool && toolUIPart.state === "output-available"
      ? (toolUIPart.output as any)?.url
      : undefined;

  return (
    <Card className="p-4 my-3 w-full max-w-[500px] rounded-md bg-white/5 border border-white/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 cursor-pointer"
      >
        <div
          className={`${needsConfirmation ? "bg-[#F48120]/10" : "bg-[#F48120]/5"} p-1.5 rounded-full flex-shrink-0`}
        >
          <Robot size={16} className="text-[#F48120]" />
        </div>
        <h4 className="font-medium flex items-center gap-2 flex-1 text-left">
          {friendlyTitle}
          {!needsConfirmation && toolUIPart.state === "output-available" && (
            <span className="text-xs text-[#F48120]/70">✓ Completed</span>
          )}
        </h4>
        <CaretDown
          size={16}
          className={`text-muted-foreground transition-transform ${isExpanded ? "rotate-180" : ""}`}
        />
      </button>

      <div
        className={`transition-all duration-200 ${isExpanded ? "max-h-[380px] opacity-100 mt-3" : "mt-2"}`}
      >
        {/* Compact, friendly message (always visible) */}
        {!isExpanded && !isLoginTool && (
          <div className="text-sm text-white/80">
            {toolUIPart.state === "input-available" && "Working..."}
            {toolUIPart.state === "output-available" && "Done."}
          </div>
        )}

        {/* Login CTA stays visible even when collapsed */}
        {isLoginTool && loginUrl && (
          <div className="mb-3 p-3 rounded border border-[#F48120]/30 bg-[#F48120]/5">
            <div className="text-sm mb-2">
              Connect your Google account to continue.
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                // Open OAuth popup from the chat card
                const popup = window.open(
                  loginUrl,
                  "google_oauth",
                  "width=500,height=700"
                );
                const timer = setInterval(() => {
                  if (!popup || popup.closed) {
                    clearInterval(timer);
                  }
                }, 500);
              }}
            >
              Sign in with Google
            </Button>
            <div className="text-xs text-muted-foreground mt-2">
              After signing in, I’ll continue automatically.
            </div>
          </div>
        )}

        {/* Details (only when expanded) */}
        {isExpanded && (
          <div className="overflow-y-auto" style={{ maxHeight: "320px" }}>
            <div className="mb-3">
              <h5 className="text-xs font-medium mb-1 text-muted-foreground">
                Arguments:
              </h5>
              <pre className="bg-background/80 p-2 rounded-md text-xs overflow-auto whitespace-pre-wrap break-words max-w-[450px]">
                {JSON.stringify(toolUIPart.input, null, 2)}
              </pre>
            </div>

            {needsConfirmation && toolUIPart.state === "input-available" && (
              <div className="flex gap-2 justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onSubmit({ toolCallId, result: APPROVAL.NO })}
                >
                  Reject
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onSubmit({ toolCallId, result: APPROVAL.YES })}
                >
                  Approve
                </Button>
              </div>
            )}

            {!needsConfirmation && toolUIPart.state === "output-available" && (
              <div className="mt-3 border-t border-[#F48120]/10 pt-3">
                <h5 className="text-xs font-medium mb-1 text-muted-foreground">
                  Result:
                </h5>
                <pre className="bg-background/80 p-2 rounded-md text-xs overflow-auto whitespace-pre-wrap break-words max-w-[450px]">
                  {(() => {
                    const result = toolUIPart.output;
                    if (isToolResultWithContent(result)) {
                      return result.content
                        .map((item: { type: string; text: string }) => {
                          if (
                            item.type === "text" &&
                            item.text.startsWith("\n~ Page URL:")
                          ) {
                            const lines = item.text.split("\n").filter(Boolean);
                            return lines
                              .map(
                                (line: string) =>
                                  `- ${line.replace("\n~ ", "")}`
                              )
                              .join("\n");
                          }
                          return item.text;
                        })
                        .join("\n");
                    }
                    return JSON.stringify(result, null, 2);
                  })()}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
