import {
  listEvents,
  createEvent as gcCreateEvent,
  updateEvent,
  deleteEvent,
  type CalendarEvent
} from "./lib/googleCalendar";

interface Env {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET?: string;
  AUTH_TOKENS: {
    get: (key: string) => Promise<string | null>;
    put: (
      key: string,
      value: string,
      options?: { expirationTtl?: number }
    ) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
}

// Helper: refresh an access token using a stored refresh token

export async function refreshAccessToken(env: Env, refreshToken: string) {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = (env as any).GOOGLE_CLIENT_SECRET as string | undefined;
  if (!clientId || !clientSecret)
    throw new Error("Missing Google OAuth client credentials");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Refresh failed: ${JSON.stringify(data)}`);
  return data as { access_token: string; expires_in?: number };
}
// --------------------
// Helpers
// --------------------
export function extractSessionId(request: Request): string | null {
  const cookie = request.headers.get("cookie") || "";
  const m = cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("session_id="));
  return m ? m.split("=")[1] : null;
}

export async function getAccessTokenForSession(
  env: Env,
  sessionId: string
): Promise<string | null> {
  const kv = (env as any).AUTH_TOKENS;
  const tokenJson = await kv.get(`session:${sessionId}`);
  if (!tokenJson) return null;

  const token = JSON.parse(tokenJson) as {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
  };

  // Still valid?
  if (
    token.access_token &&
    token.expires_at &&
    Date.now() < token.expires_at - 60000
  ) {
    return token.access_token;
  }

  // Try refresh
  if (token.refresh_token) {
    const refreshed = await refreshAccessToken(env, token.refresh_token);
    const newExpiresAt = refreshed.expires_in
      ? Date.now() + Number(refreshed.expires_in) * 1000
      : undefined;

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

export async function resolveAccessToken(
  env: Env,
  request: Request,
  body: { accessToken?: string }
): Promise<string | null> {
  if (body.accessToken) return body.accessToken;
  const sessionId = extractSessionId(request);
  if (sessionId) return await getAccessTokenForSession(env, sessionId);
  return null;
}

// --------------------
// Session handlers
// --------------------
export async function handleSession(
  env: Env,
  request: Request
): Promise<Response> {
  switch (request.method) {
    case "GET": {
      const sessionId = extractSessionId(request);
      if (!sessionId) {
        return Response.json({ authenticated: false });
      }

      // Ensure we have a fresh token if possible (may update KV)
      const accessToken = await getAccessTokenForSession(env, sessionId);
      if (!accessToken) {
        return Response.json({ authenticated: false });
      }

      // Re-read from KV to return current expiry information
      const latest = await (env as any).AUTH_TOKENS.get(`session:${sessionId}`);
      const parsed = latest ? JSON.parse(latest) : {};

      return Response.json({
        authenticated: true,
        accessToken,
        expiresAt: parsed.expires_at
      });
    }

    case "DELETE": {
      const sessionId = extractSessionId(request);
      if (sessionId) {
        await (env as any).AUTH_TOKENS.delete(`session:${sessionId}`);
        const host = request.headers.get("host") || "";
        const isLocal =
          host.includes("localhost") || host.includes("127.0.0.1");
        const clearCookie = `session_id=; HttpOnly; Path=/; SameSite=Lax${
          isLocal ? "" : "; Secure"
        }; Max-Age=0`;
        return new Response(null, {
          status: 200,
          headers: { "Set-Cookie": clearCookie }
        });
      }
      return new Response(null, { status: 204 });
    }

    default:
      return new Response("Method not allowed", { status: 405 });
  }
}

// Convenience handler for sign out via a simple POST to /api/session/signout
export async function handleSessionSignOut(
  env: Env,
  request: Request
): Promise<Response> {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405 });
  // Reuse DELETE behavior
  return handleSession(
    env,
    new Request(new URL(request.url), {
      method: "DELETE",
      headers: request.headers
    })
  );
}

export async function handleSessionProbe(
  env: Env,
  request: Request
): Promise<Response> {
  const sessionId = extractSessionId(request);
  if (!sessionId) return new Response(null, { status: 204 });
  const tokenJson = await (env as any).AUTH_TOKENS.get(`session:${sessionId}`);
  return tokenJson
    ? new Response(null, { status: 200 })
    : new Response(null, { status: 204 });
}

// --------------------
// Calendar handlers
// --------------------
export async function handleCalendarList(
  env: Env,
  request: Request
): Promise<Response> {
  const body = (await request.json()) as {
    accessToken?: string;
    calendarId?: string;
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  };

  const accessToken = await resolveAccessToken(env, request, body);
  if (!accessToken)
    return new Response("No access token available", { status: 401 });

  const events = await listEvents({
    accessToken,
    calendarId: body.calendarId,
    timeMin: body.timeMin,
    timeMax: body.timeMax,
    maxResults: body.maxResults
  });
  return Response.json(events);
}

export async function handleCalendarCreate(
  env: Env,
  request: Request
): Promise<Response> {
  const body = (await request.json()) as {
    accessToken?: string;
    calendarId?: string;
    event: Partial<CalendarEvent> & {
      start: CalendarEvent["start"];
      end: CalendarEvent["end"];
    };
  };

  const accessToken = await resolveAccessToken(env, request, body);
  if (!accessToken)
    return new Response("No access token available", { status: 401 });

  const ev = await gcCreateEvent({
    accessToken,
    calendarId: body.calendarId,
    event: body.event
  });
  return Response.json(ev);
}

export async function handleCalendarDelete(
  env: Env,
  request: Request
): Promise<Response> {
  const body = (await request.json()) as {
    accessToken?: string;
    calendarId?: string;
    eventId: string;
  };

  const accessToken = await resolveAccessToken(env, request, body);
  if (!accessToken)
    return new Response("No access token available", { status: 401 });

  const result = await deleteEvent({
    accessToken,
    calendarId: body.calendarId,
    eventId: body.eventId
  });
  return Response.json(result);
}

export async function handleCalendarUpdate(
  env: Env,
  request: Request
): Promise<Response> {
  const body = (await request.json()) as {
    accessToken?: string;
    calendarId?: string;
    eventId: string;
    patch: Partial<CalendarEvent>;
  };

  const accessToken = await resolveAccessToken(env, request, body);
  if (!accessToken)
    return new Response("No access token available", { status: 401 });

  const ev = await updateEvent({
    accessToken,
    calendarId: body.calendarId,
    eventId: body.eventId,
    patch: body.patch
  });
  return Response.json(ev);
}
