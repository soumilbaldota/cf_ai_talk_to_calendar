import { routeAgentRequest, type Schedule } from "agents";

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
import { listEvents, createEvent as gcCreateEvent, updateEvent, deleteEvent, type CalendarEvent } from "./lib/googleCalendar";

const model = google("gemini-2.5-flash");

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
  ) {
    
    const allTools = {
      ...tools,
      ...this.mcp.getAITools()
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Clean up incomplete tool calls to prevent API errors
        const cleanedMessages = cleanupMessages(this.messages);

        // Process any pending tool calls from previous messages
        // This handles human-in-the-loop confirmations for tools
        const processedMessages = await processToolCalls({
          messages: cleanedMessages,
          dataStream: writer,
          tools: allTools,
          executions
        });

        const result = streamText({
    system: `You are a helpful assistant that can do various tasks. instead call the appropriate calendar tool (getCalendarEvents, createCalendarEvent, moveCalendarEvent, cancelCalendarEvent). If a tool requires confirmation, present a short confirmation prompt but do not request the raw access token. Be mindful of privacy and only access calendar data when necessary.

  ${getSchedulePrompt({ date: new Date() })}

  If the user asks to schedule a task, use the schedule tool to schedule the task.
  `,

          messages: convertToModelMessages(processedMessages),
          model,
          tools: allTools,
          // Type boundary: streamText expects specific tool types, but base class uses ToolSet
          // This is safe because our tools satisfy ToolSet interface (verified by 'satisfies' in tools.ts)
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<
            typeof allTools
          >,
          stopWhen: stepCountIs(10)
        });

        writer.merge(result.toUIMessageStream());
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

/**
 * Worker entry point that routes incoming requests to the appropriate handler
 */
export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/google-client-id") {
      const clientId = env.GOOGLE_CLIENT_ID || "";
      return Response.json({ clientId });
    }
    // Server-side OAuth start: redirect user to Google's consent screen
    if (url.pathname === "/auth/google/start") {
      const clientId = env.GOOGLE_CLIENT_ID;
      if (!clientId) return new Response("Missing GOOGLE_CLIENT_ID", { status: 500 });
      const origin = request.headers.get("Origin") || new URL(request.url).origin;
      const redirectUri = `${origin}/auth/google/callback`;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "https://www.googleapis.com/auth/calendar.events",
        access_type: "offline",
        prompt: "consent"
      });
      return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
    }

    // Server-side OAuth callback: exchange code for tokens and store in KV, set opaque session cookie
    if (url.pathname === "/auth/google/callback") {
      const code = url.searchParams.get("code");
      if (!code) {
        return new Response("Missing code", { status: 400 });
      }
      const clientId = env.GOOGLE_CLIENT_ID;
      const clientSecret = (env as any).GOOGLE_CLIENT_SECRET as string | undefined;
      const origin = request.headers.get("Origin") || new URL(request.url).origin;
      const redirectUri = `${origin}/auth/google/callback`;
      if (!clientId || !clientSecret) {
        return new Response("Missing Google OAuth client credentials on server", { status: 500 });
      }

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code"
        })
      });

      const tokenData = await tokenRes.json();
      if (!tokenRes.ok) {
        return new Response(`Token exchange failed: ${JSON.stringify(tokenData)}`, { status: 500 });
      }

      // Normalize and store token in KV under session:{id}
      const tokenObj = tokenData as { access_token?: string; refresh_token?: string; expires_in?: number };
      const expiresAt = tokenObj.expires_in ? Date.now() + Number(tokenObj.expires_in) * 1000 : undefined;
      const store = {
        access_token: tokenObj.access_token,
        refresh_token: tokenObj.refresh_token,
        expires_in: tokenObj.expires_in,
        expires_at: expiresAt
      } as const;

      // Store without an automatic TTL so we retain the refresh_token; we'll honor expires_at for refreshes
      const sessionId = crypto.randomUUID();
      await (env as any).AUTH_TOKENS.put(`session:${sessionId}`, JSON.stringify(store));

      // If running on localhost in dev, omit Secure so the cookie can be set over http
      const host = request.headers.get('host') || '';
      const isLocal = host.includes('localhost') || host.includes('127.0.0.1');
      const cookie = `session_id=${sessionId}; HttpOnly; Path=/; SameSite=Lax${isLocal ? '' : '; Secure'}`;
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Signed in</title></head><body><script>
        try {
          if (window.opener) {
            // use wildcard targetOrigin so dev setups with different origins still receive the message
            window.opener.postMessage({ type: 'google_oauth_server', success: true }, '*');
          }
        } catch (e) {
          // ignore
        }
        // Try to close the popup. Some browsers require a user gesture; use a short timeout to allow postMessage to deliver.
        setTimeout(() => {
          try { window.close(); } catch (e) { /* ignore */ }
        }, 200);
      </script>
      <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, 'Helvetica Neue', Arial; padding: 16px;">Signed in. You may close this window.</div>
      </body></html>`;
      return new Response(html, { status: 200, headers: { "Content-Type": "text/html", "Set-Cookie": cookie } });
    }

    // Helper: refresh an access token using a stored refresh_token
    async function refreshAccessToken(env: Env, refreshToken: string) {
      const clientId = env.GOOGLE_CLIENT_ID;
      const clientSecret = (env as any).GOOGLE_CLIENT_SECRET as string | undefined;
      if (!clientId || !clientSecret) throw new Error('Missing Google OAuth client credentials');

      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(`Refresh failed: ${JSON.stringify(data)}`);
      return data as { access_token: string; expires_in?: number };
    }

    // Helper: get a fresh access token for a session, refreshing if necessary
    async function getAccessTokenForSession(env: Env, sessionId: string): Promise<string | null> {
      const kv = (env as any).AUTH_TOKENS;
      const tokenJson = await kv.get(`session:${sessionId}`);
      if (!tokenJson) return null;
      const token = JSON.parse(tokenJson) as { access_token?: string; refresh_token?: string; expires_at?: number };
      if (token.access_token && token.expires_at && Date.now() < token.expires_at - 60000) {
        // not expired (with 60s buffer)
        return token.access_token;
      }
      if (token.refresh_token) {
        const refreshed = await refreshAccessToken(env, token.refresh_token);
        const newExpiresAt = refreshed.expires_in ? Date.now() + Number(refreshed.expires_in) * 1000 : undefined;
        const merged = {
          access_token: refreshed.access_token,
          refresh_token: token.refresh_token,
          expires_in: refreshed.expires_in,
          expires_at: newExpiresAt
        };
        await kv.put(`session:${sessionId}`, JSON.stringify(merged));
        return refreshed.access_token;
      }
      return token.access_token || null;
    }
    // Simple API proxies for client-side calendar operations
    if (url.pathname === '/api/session' && request.method === 'GET') {
      const cookie = request.headers.get('cookie') || '';
      const m = cookie.split(';').map((s) => s.trim()).find((s) => s.startsWith('session_id='));
      if (!m) return new Response(null, { status: 204 });
      try {
        const sessionId = m.split('=')[1];
        const tokenJson = await (env as any).AUTH_TOKENS.get(`session:${sessionId}`);
        if (!tokenJson) return new Response(null, { status: 204 });
        return new Response(null, { status: 200 });
      } catch (e) {
        return new Response(null, { status: 204 });
      }
    }
    if (url.pathname === "/api/calendar/list" && request.method === "POST") {
      const body = (await request.json()) as { accessToken?: string; calendarId?: string; timeMin?: string; timeMax?: string; maxResults?: number };
      let { accessToken, calendarId, timeMin, timeMax, maxResults } = body;
      if (!accessToken) {
        const cookie = request.headers.get("cookie") || "";
        const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
        if (m) {
          try {
            const sessionId = m.split("=")[1];
            accessToken = await getAccessTokenForSession(env, sessionId) || undefined;
          } catch (e) {
            // ignore
          }
        }
      }
      try {
        if (!accessToken) return new Response("No access token available", { status: 401 });
        const events = await listEvents({ accessToken, calendarId, timeMin, timeMax, maxResults });
        return Response.json(events);
      } catch (err) {
        return new Response(String(err), { status: 500 });
      }
    }

    if (url.pathname === "/api/calendar/create" && request.method === "POST") {
      const body = (await request.json()) as { accessToken?: string; calendarId?: string; event: Partial<CalendarEvent> & { start: CalendarEvent['start']; end: CalendarEvent['end'] } };
      let { accessToken, calendarId, event } = body;
      if (!accessToken) {
        const cookie = request.headers.get("cookie") || "";
        const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
        if (m) {
          try {
            const sessionId = m.split("=")[1];
            accessToken = await getAccessTokenForSession(env, sessionId) || undefined;
          } catch (e) {
            // ignore
          }
        }
      }
      try {
        if (!accessToken) return new Response("No access token available", { status: 401 });
        const ev = await gcCreateEvent({ accessToken, calendarId, event });
        return Response.json(ev);
      } catch (err) {
        return new Response(String(err), { status: 500 });
      }
    }

    if (url.pathname === "/api/calendar/delete" && request.method === "POST") {
      const body = (await request.json()) as { accessToken?: string; calendarId?: string; eventId: string };
      let { accessToken, calendarId, eventId } = body;
      if (!accessToken) {
        const cookie = request.headers.get("cookie") || "";
        const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
        if (m) {
          try {
            const sessionId = m.split("=")[1];
            accessToken = await getAccessTokenForSession(env, sessionId) || undefined;
          } catch (e) {
            // ignore
          }
        }
      }
      try {
        if (!accessToken) return new Response("No access token available", { status: 401 });
        await deleteEvent({ accessToken, calendarId, eventId });
        return new Response(null, { status: 204 });
      } catch (err) {
        return new Response(String(err), { status: 500 });
      }
    }

    if (url.pathname === "/api/calendar/update" && request.method === "POST") {
      const body = (await request.json()) as { accessToken?: string; calendarId?: string; eventId: string; patch: Partial<CalendarEvent> };
      let { accessToken, calendarId, eventId, patch } = body;
      if (!accessToken) {
        const cookie = request.headers.get("cookie") || "";
        const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
        if (m) {
          try {
            const sessionId = m.split("=")[1];
            accessToken = await getAccessTokenForSession(env, sessionId) || undefined;
          } catch (e) {
            // ignore
          }
        }
      }
      try {
        if (!accessToken) return new Response("No access token available", { status: 401 });
        const ev = await updateEvent({ accessToken, calendarId, eventId, patch });
        return Response.json(ev);
      } catch (err) {
        return new Response(String(err), { status: 500 });
      }
    }
    // Session probe: client can call this to check if a server-side session exists
    if (url.pathname === "/api/session" && request.method === "GET") {
      const cookie = request.headers.get("cookie") || "";
      const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
      if (!m) return new Response(null, { status: 204 });
      const sessionId = m.split("=")[1];
      const tokenJson = await (env as any).AUTH_TOKENS.get(`session:${sessionId}`);
      if (!tokenJson) return new Response(null, { status: 204 });
      return new Response(null, { status: 200 });
    }
    
    // Before routing to the agent, if this is a JSON request originating from the client
    // and the user has a session cookie, inject accessToken into the request body and
    // into each message.metadata.body so that tools can find it in agent messages.
    try {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const raw = await request.clone().text();
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            const cookie = request.headers.get("cookie") || "";
            const m = cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
            if (m) {
              try {
                const sessionId = m.split("=")[1];
                const token = await getAccessTokenForSession(env, sessionId);
                if (token) {
                  // attach top-level
                  if (typeof parsed === "object" && parsed !== null) {
                    (parsed as any).accessToken = (parsed as any).accessToken || token;
                    // also attach into messages' metadata.body if present
                    if (Array.isArray((parsed as any).messages)) {
                      for (const msg of (parsed as any).messages) {
                        msg.metadata = msg.metadata || {};
                        msg.metadata.body = { ...(msg.metadata.body || {}), accessToken: msg.metadata?.body?.accessToken || token };
                      }
                    }
                  }
                  const newReq = new Request(request.url, {
                    method: request.method,
                    headers: request.headers,
                    body: JSON.stringify(parsed),
                    redirect: request.redirect
                  });
                  const routed = await routeAgentRequest(newReq, env);
                  return routed || new Response("Not found", { status: 404 });
                }
              } catch (e) {
                // fall through to default routing
              }
            }
          } catch (e) {
            // not JSON or parse failed
          }
        }
      }
    } catch (e) {
      // ignore errors here and fallback to default routing
    }

    return (
      // Route the request to our agent or return 404 if not found
      (await routeAgentRequest(request, env)) ||
      new Response("Not found", { status: 404 })
    );
  }
} satisfies ExportedHandler<Env>;
