/** biome-ignore-all lint/correctness/useUniqueElementIds: it's alright */
import { useEffect, useState, useRef, useCallback } from "react";
import { useAgent } from "agents/react";
import { isToolUIPart } from "ai";
import { useAgentChat } from "agents/ai-react";
import type { UIMessage } from "@ai-sdk/react";
import type { tools } from "./tools";

// Component imports
import { Button } from "@/components/button/Button";
import { Card } from "@/components/card/Card";
import { Avatar } from "@/components/avatar/Avatar";
import { Textarea } from "@/components/textarea/Textarea";
import { MemoizedMarkdown } from "@/components/memoized-markdown";
import { ToolInvocationCard } from "@/components/tool-invocation-card/ToolInvocationCard";
// Top-bar GoogleAuthButton removed; auth happens inside chat
import CalendarCanvas from "./components/calendar/CalendarCanvas";
import type { OAuthToken } from "./lib/googleClient";
import GlassLayout from "./components/chat/GlassLayout";
import { Bubble, Timestamp } from "./components/chat/Bubble";

// Icon imports
import {
  Moon,
  Robot,
  Sun,
  Trash,
  PaperPlaneTilt,
  Stop
} from "@phosphor-icons/react";

// List of tools that require human confirmation
// NOTE: this should match the tools that don't have execute functions in tools.ts
const toolsRequiringConfirmation: (keyof typeof tools)[] = [];

export default function Chat() {
  // Top bar client id removed
  const [googleToken, setGoogleToken] = useState<OAuthToken | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [showCalendar, setShowCalendar] = useState(true);
  const [lastUserMessage, setLastUserMessage] = useState<string | null>(null);
  const [pendingAutoRetry, setPendingAutoRetry] = useState(false);
  // Render setting: when false, suppress tool cards for a ChatGPT-like text-only view.
  // We still show the Google login card so users can authenticate inline.
  const SHOW_TOOL_CARDS = false;

  // Function to check session and get token
  const checkSessionAndToken = useCallback(async () => {
    try {
      const s = await fetch("/api/session", {
        headers: { Accept: "application/json" }
      });
      const data = (await s.json()) as {
        authenticated?: boolean;
        accessToken?: string;
        expiresAt?: number;
      };
      const isValid = !!data.authenticated;
      setIsSignedIn(isValid);

      if (isValid) {
        if (data.accessToken) {
          setGoogleToken({
            accessToken: data.accessToken,
            expiresIn: data.expiresAt
              ? Math.floor((data.expiresAt - Date.now()) / 1000)
              : null,
            tokenType: "Bearer"
          });
        }
      } else {
        setGoogleToken(null);
        setShowCalendar(false);
      }
    } catch (e) {
      setIsSignedIn(false);
      setGoogleToken(null);
      setShowCalendar(false);
    }
  }, []);

  useEffect(() => {
    // check session and token on load
    checkSessionAndToken();
  }, [checkSessionAndToken]);

  // Listen for server-side OAuth popup completion message and update signed-in state
  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      // Accept messages from the popup even if origin differs in dev (the server posts with '*')
      if (
        ev.data &&
        ev.data.type === "google_oauth_server" &&
        ev.data.success
      ) {
        // Re-check server session and get token
        checkSessionAndToken().then(() => {
          // Flag an auto-retry so the last intent can resume once the token is present
          setPendingAutoRetry(true);
        });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    // Check localStorage first, default to dark if not found
    const savedTheme = localStorage.getItem("theme");
    return (savedTheme as "dark" | "light") || "dark";
  });
  // Debug UI removed
  const [textareaHeight, setTextareaHeight] = useState("auto");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    // Apply theme class on mount and when theme changes
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    } else {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    }

    // Save theme preference to localStorage
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Scroll to bottom on mount
  useEffect(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  const toggleTheme = () => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);
  };

  const agent = useAgent({
    agent: "chat"
  });

  const [agentInput, setAgentInput] = useState("");
  const handleAgentInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setAgentInput(e.target.value);
  };

  const handleAgentSubmit = async (
    e: React.FormEvent,
    extraData: Record<string, unknown> = {}
  ) => {
    e.preventDefault();
    if (!agentInput.trim()) return;

    const message = agentInput;
    setAgentInput("");
    setLastUserMessage(message);

    // First check if we have a valid session
    if (isSignedIn && !googleToken?.accessToken) {
      // Refresh the token
      try {
        const sessionResponse = await fetch("/api/session", {
          headers: { Accept: "application/json" }
        });
        const tokenData = (await sessionResponse.json()) as {
          authenticated?: boolean;
          accessToken?: string;
          expiresAt?: number;
        };
        if (tokenData.authenticated && tokenData.accessToken) {
          setGoogleToken({
            accessToken: tokenData.accessToken,
            expiresIn: tokenData.expiresAt
              ? Math.floor((tokenData.expiresAt - Date.now()) / 1000)
              : null,
            tokenType: "Bearer"
          });
        }
      } catch (e) {
        console.error("Failed to refresh token:", e);
      }
    }

    // Create message metadata with the token
    const messageMetadata: {
      createdAt: string;
      accessToken?: string;
      timeZone?: string;
      tzOffsetMinutes?: number;
      clientNow?: string;
    } = {
      createdAt: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      tzOffsetMinutes: new Date().getTimezoneOffset(),
      clientNow: new Date().toISOString()
    };

    // Add token to metadata if available (lets the agent pick it up without exposing in content)
    if (googleToken?.accessToken)
      messageMetadata.accessToken = googleToken.accessToken;

    // Send message to agent
    await sendMessage({
      role: "user",
      parts: [{ type: "text", text: message }],
      metadata: messageMetadata
    });
  };

  const {
    messages: agentMessages,
    addToolResult,
    clearHistory,
    status,
    sendMessage,
    stop
  } = useAgentChat<
    unknown,
    UIMessage<{
      createdAt: string;
      accessToken?: string;
      timeZone?: string;
      tzOffsetMinutes?: number;
      clientNow?: string;
    }>
  >({
    agent
  });

  // After login completes, if we have a token and a last user intent, auto-resubmit it once.
  useEffect(() => {
    const canRetry =
      pendingAutoRetry &&
      isSignedIn &&
      !!googleToken?.accessToken &&
      !!lastUserMessage;
    if (!canRetry) return;
    (async () => {
      try {
        await sendMessage({
          role: "user",
          parts: [{ type: "text", text: lastUserMessage as string }],
          metadata: {
            createdAt: new Date().toISOString(),
            accessToken: googleToken?.accessToken,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            tzOffsetMinutes: new Date().getTimezoneOffset(),
            clientNow: new Date().toISOString()
          }
        });
      } finally {
        setPendingAutoRetry(false);
      }
    })();
  }, [
    pendingAutoRetry,
    isSignedIn,
    googleToken?.accessToken,
    lastUserMessage,
    sendMessage
  ]);

  // Scroll to bottom when messages change
  useEffect(() => {
    agentMessages.length > 0 && scrollToBottom();
  }, [agentMessages, scrollToBottom]);

  const pendingToolCallConfirmation = agentMessages.some((m: UIMessage) =>
    m.parts?.some(
      (part) =>
        isToolUIPart(part) &&
        part.state === "input-available" &&
        // Manual check inside the component
        toolsRequiringConfirmation.includes(
          part.type.replace("tool-", "") as keyof typeof tools
        )
    )
  );

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="flex h-screen w-full">
      {/* Main Chat Area */}
      <div
        className={`transition-all duration-300 ${showCalendar && googleToken?.accessToken ? "flex-1 max-w-none" : "w-full"}`}
      >
        <GlassLayout
          header={
            <div className="w-full flex items-center gap-3">
              <div className="flex items-center justify-center h-8 w-8">
                <svg
                  width="28px"
                  height="28px"
                  className="text-[#F48120]"
                  data-icon="agents"
                >
                  <title>Cloudflare Agents</title>
                  <symbol id="ai:local:agents" viewBox="0 0 80 79">
                    <path
                      fill="currentColor"
                      d="M69.3 39.7c-3.1 0-5.8 2.1-6.7 5H48.3V34h4.6l4.5-2.5c1.1.8 2.5 1.2 3.9 1.2 3.8 0 7-3.1 7-7s-3.1-7-7-7-7 3.1-7 7c0 .9.2 1.8.5 2.6L51.9 30h-3.5V18.8h-.1c-1.3-1-2.9-1.6-4.5-1.9h-.2c-1.9-.3-3.9-.1-5.8.6-.4.1-.8.3-1.2.5h-.1c-.1.1-.2.1-.3.2-1.7 1-3 2.4-4 4 0 .1-.1.2-.1.2l-.3.6c0 .1-.1.1-.1.2v.1h-.6c-2.9 0-5.7 1.2-7.7 3.2-2.1 2-3.2 4.8-3.2 7.7 0 .7.1 1.4.2 2.1-1.3.9-2.4 2.1-3.2 3.5s-1.2 2.9-1.4 4.5c-.1 1.6.1 3.2.7 4.7s1.5 2.9 2.6 4c-.8 1.8-1.2 3.7-1.1 5.6 0 1.9.5 3.8 1.4 5.6s2.1 3.2 3.6 4.4c1.3 1 2.7 1.7 4.3 2.2v-.1q2.25.75 4.8.6h.1c0 .1.1.1.1.1.9 1.7 2.3 3 4 4 .1.1.2.1.3.2h.1c.4.2.8.4 1.2.5 1.4.6 3 .8 4.5.7.4 0 .8-.1 1.3-.1h.1c1.6-.3 3.1-.9 4.5-1.9V62.9h3.5l3.1 1.7c-.3.8-.5 1.7-.5 2.6 0 3.8 3.1 7 7 7s7-3.1 7-7-3.1-7-7-7c-1.5 0-2.8.5-3.9 1.2l-4.6-2.5h-4.6V48.7h14.3c.9 2.9 3.5 5 6.7 5 3.8 0 7-3.1 7-7s-3.1-7-7-7m-7.9-16.9c1.6 0 3 1.3 3 3s-1.3 3-3 3-3-1.3-3-3 1.4-3 3-3m0 41.4c1.6 0 3 1.3 3 3s-1.3 3-3 3-3-1.3-3-3 1.4-3 3-3M44.3 72c-.4.2-.7.3-1.1.3-.2 0-.4.1-.5.1h-.2c-.9.1-1.7 0-2.6-.3-1-.3-1.9-.9-2.7-1.7-.7-.8-1.3-1.7-1.6-2.7l-.3-1.5v-.7q0-.75.3-1.5c.1-.2.1-.4.2-.7s.3-.6.5-.9c0-.1.1-.1.1-.2.1-.1.1-.2.2-.3s.1-.2.2-.3c0 0 0-.1.1-.1l.6-.6-2.7-3.5c-1.3 1.1-2.3 2.4-2.9 3.9-.2.4-.4.9-.5 1.3v.1c-.1.2-.1.4-.1.6-.3 1.1-.4 2.3-.3 3.4-.3 0-.7 0-1-.1-2.2-.4-4.2-1.5-5.5-3.2-1.4-1.7-2-3.9-1.8-6.1q.15-1.2.6-2.4l.3-.6c.1-.2.2-.4.3-.5 0 0 0-.1.1-.1.4-.7.9-1.3 1.5-1.9 1.6-1.5 3.8-2.3 6-2.3q1.05 0 2.1.3v-4.5c-.7-.1-1.4-.2-2.1-.2-1.8 0-3.5.4-5.2 1.1-.7.3-1.3.6-1.9 1s-1.1.8-1.7 1.3c-.3.2-.5.5-.8.8-.6-.8-1-1.6-1.3-2.6-.2-1-.2-2 0-2.9.2-1 .6-1.9 1.3-2.6.6-.8 1.4-1.4 2.3-1.8l1.8-.9-.7-1.9c-.4-1-.5-2.1-.4-3.1s.5-2.1 1.1-2.9q.9-1.35 2.4-2.1c.9-.5 2-.8 3-.7.5 0 1 .1 1.5.2 1 .2 1.8.7 2.6 1.3s1.4 1.4 1.8 2.3l4.1-1.5c-.9-2-2.3-3.7-4.2-4.9q-.6-.3-.9-.6c.4-.7 1-1.4 1.6-1.9.8-.7 1.8-1.1 2.9-1.3.9-.2 1.7-.1 2.6 0 .4.1.7.2 1.1.3V72zm25-22.3c-1.6 0-3-1.3-3-3 0-1.6 1.3-3 3-3s3 1.3 3 3c0 1.6-1.3 3-3 3"
                    />
                  </symbol>
                  <use href="#ai:local:agents" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="font-semibold text-base">TalkToCalendar</h2>
              </div>
              {/* Removed top-bar Sign In; auth happens inline in chat */}
              {isSignedIn && (
                <button
                  className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 transition text-sm ml-2"
                  onClick={() => setShowCalendar((s) => !s)}
                >
                  {showCalendar ? "Hide Calendar" : "Show Calendar"}
                </button>
              )}
              <Button
                variant="ghost"
                size="md"
                shape="square"
                className="rounded-full h-9 w-9"
                onClick={toggleTheme}
              >
                {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
              </Button>
              <Button
                variant="ghost"
                size="md"
                shape="square"
                className="rounded-full h-9 w-9"
                onClick={clearHistory}
              >
                <Trash size={20} />
              </Button>
            </div>
          }
          footer={
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAgentSubmit(e, {
                  annotations: {
                    hello: "world"
                  }
                });
                setTextareaHeight("auto"); // Reset height after submission
              }}
              className=""
            >
              <div className="flex items-center gap-2">
                <div className="flex-1 relative">
                  <Textarea
                    disabled={pendingToolCallConfirmation}
                    placeholder={
                      pendingToolCallConfirmation
                        ? "Please respond to the tool confirmation above..."
                        : "iMessage your agent..."
                    }
                    className="flex w-full border border-neutral-200 dark:border-white/10 px-3 py-2 rounded-2xl bg-white/90 dark:bg-white/10 backdrop-blur-xl text-neutral-900 dark:text-white placeholder:text-neutral-500 dark:placeholder:text-white/60 focus-visible:ring-2 focus-visible:ring-neutral-300 dark:focus-visible:ring-white/20"
                    value={agentInput}
                    onChange={(e) => {
                      handleAgentInputChange(e);
                      e.target.style.height = "auto";
                      e.target.style.height = `${e.target.scrollHeight}px`;
                      setTextareaHeight(`${e.target.scrollHeight}px`);
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        handleAgentSubmit(e as unknown as React.FormEvent);
                        setTextareaHeight("auto");
                      }
                    }}
                    rows={2}
                    style={{ height: textareaHeight }}
                  />
                  <div className="absolute bottom-0 right-0 p-2 w-fit flex flex-row justify-end">
                    {status === "submitted" || status === "streaming" ? (
                      <button
                        type="button"
                        onClick={stop}
                        className="inline-flex items-center cursor-pointer justify-center gap-2 whitespace-nowrap text-sm font-medium bg-white/20 hover:bg-white/30 rounded-full p-1.5 border border-white/20"
                        aria-label="Stop generation"
                      >
                        <Stop size={16} />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="inline-flex items-center cursor-pointer justify-center gap-2 whitespace-nowrap text-sm font-medium bg-white/20 hover:bg-white/30 rounded-full p-1.5 border border-white/20"
                        disabled={
                          pendingToolCallConfirmation || !agentInput.trim()
                        }
                        aria-label="Send message"
                      >
                        <PaperPlaneTilt size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
          }
        >
          {/* Messages */}
          <div className="space-y-2">
            {agentMessages.length === 0 && (
              <div className="h-full flex items-center justify-center">
                <Card className="p-6 max-w-md mx-auto bg-white/80 dark:bg-white/10 border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white">
                  <div className="text-center space-y-4">
                    <div className="bg-[#F48120]/10 text-[#F48120] rounded-full p-3 inline-flex">
                      <Robot size={24} />
                    </div>
                    <h3 className="font-semibold text-lg">
                      Smart Calendar Planning Assistant
                    </h3>
                    <p className="text-neutral-600 dark:text-muted-foreground text-sm">
                      I can help you manage your Google Calendar and create detailed plans. Try asking me:
                    </p>
                    <ul className="text-sm text-left space-y-2 text-neutral-700 dark:text-neutral-300">
                      <li className="flex items-center gap-2">
                        <span className="text-[#F48120]">•</span>
                        <span>"Get my schedule for today"</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[#F48120]">•</span>
                        <span>"Plan a 3-day trip to San Francisco"</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[#F48120]">•</span>
                        <span>"Find the best time for a team meeting"</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[#F48120]">•</span>
                        <span>"Schedule my flight arrival and ground transport"</span>
                      </li>
                    </ul>
                  </div>
                </Card>
              </div>
            )}

            {agentMessages.map((m, index) => {
              const isUser = m.role === "user";
              const showAvatar =
                index === 0 || agentMessages[index - 1]?.role !== m.role;

              return (
                <div key={m.id}>
                  {false && (
                    <pre className="text-xs text-muted-foreground overflow-scroll">
                      {JSON.stringify(m, null, 2)}
                    </pre>
                  )}
                  <div className="px-1">
                    {!isUser && showAvatar && <Avatar username={"AI"} />}
                    <div>
                      {m.parts?.map((part, i) => {
                        if (part.type === "text") {
                          return (
                            // biome-ignore lint/suspicious/noArrayIndexKey: immutable index
                            <div key={i}>
                              <Bubble side={isUser ? "right" : "left"}>
                                <MemoizedMarkdown
                                  id={`${m.id}-${i}`}
                                  content={part.text.replace(
                                    /^scheduled message: /,
                                    ""
                                  )}
                                />
                              </Bubble>
                              <Timestamp>
                                {formatTime(
                                  m.metadata?.createdAt
                                    ? new Date(m.metadata.createdAt)
                                    : new Date()
                                )}
                              </Timestamp>
                            </div>
                          );
                        }

                        if (isToolUIPart(part)) {
                          const toolCallId = part.toolCallId;
                          const toolName = part.type.replace("tool-", "");
                          const needsConfirmation =
                            toolsRequiringConfirmation.includes(
                              toolName as keyof typeof tools
                            );

                          // Hide tool cards when disabled, except the inline Google login card
                          if (
                            !SHOW_TOOL_CARDS &&
                            part.type !== "tool-getGoogleLoginUrl"
                          )
                            return null;

                          return (
                            <ToolInvocationCard
                              // biome-ignore lint/suspicious/noArrayIndexKey: using index is safe here as the array is static
                              key={`${toolCallId}-${i}`}
                              toolUIPart={part}
                              toolCallId={toolCallId}
                              needsConfirmation={needsConfirmation}
                              onSubmit={({ toolCallId, result }) => {
                                // Do not attach access tokens to tool results; auth is handled server-side.
                                addToolResult({
                                  tool: part.type.replace("tool-", ""),
                                  toolCallId,
                                  output: result
                                });
                              }}
                              addToolResult={(toolCallId, result) => {
                                // Do not attach access tokens to tool results; auth is handled server-side.
                                addToolResult({
                                  tool: part.type.replace("tool-", ""),
                                  toolCallId,
                                  output: result
                                });
                              }}
                            />
                          );
                        }
                        return null;
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
          {/* Calendar panel removed from here - moved to sidebar */}
        </GlassLayout>
      </div>

      {/* Calendar Sidebar */}
      {showCalendar && googleToken?.accessToken && (
        <div className="w-[650px] max-w-[40vw] min-w-0 bg-white/90 dark:bg-black/20 backdrop-blur-xl border-l border-neutral-200 dark:border-white/10 flex flex-col max-md:absolute max-md:inset-0 max-md:z-50 max-md:w-full max-md:max-w-none">
          <div className="p-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-white">Calendar</h3>
            <button
              className="md:hidden px-2 py-1 text-sm text-neutral-700 dark:text-white/80 hover:text-neutral-900 dark:hover:text-white"
              onClick={() => setShowCalendar(false)}
            >
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <CalendarCanvas accessToken={googleToken!.accessToken} />
          </div>
        </div>
      )}
    </div>
  );
}
