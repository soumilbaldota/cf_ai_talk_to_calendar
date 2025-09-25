import { routeAgentRequest } from "agents";
import {
  handleSession,
  handleSessionProbe,
  handleCalendarList,
  handleCalendarCreate,
  handleCalendarDelete,
  handleCalendarUpdate,
  extractSessionId,
  getAccessTokenForSession,
} from "./routes";

export { Chat } from "./chat-agent";

/**
 * Handle /google-client-id
 */
function handleGoogleClientId(env: Env) {
  const clientId = env.GOOGLE_CLIENT_ID || "";
  return Response.json({ clientId });
}

/**
 * Handle /auth/google/start
 */
async function handleGoogleAuthStart(request: Request, env: Env) {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) return new Response("Missing GOOGLE_CLIENT_ID", { status: 500 });

  const origin = request.headers.get("Origin") || new URL(request.url).origin;
  const redirectUri = `${origin}/auth/google/callback`;

  // If the user already has a session with a refresh token, we don't need to force consent again.
  // This reduces unnecessary re-prompts in some browsers.
  let prompt = "consent";
  try {
    const cookieHeader = request.headers.get("cookie") || "";
    const m = cookieHeader.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
    const sessionId = m ? m.split("=")[1] : null;
    if (sessionId) {
      const raw = (env as any).AUTH_TOKENS && await (env as any).AUTH_TOKENS.get(`session:${sessionId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.refresh_token) {
          // Avoid forcing consent if a refresh token already exists
          prompt = "select_account"; // still allows switching account if needed
        }
      }
    }
  } catch {}

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt,
  });

  return Response.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  );
}

/**
 * Handle /auth/google/callback
 */
async function handleGoogleAuthCallback(request: Request, env: Env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return new Response("Missing code", { status: 400 });

  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = (env as any).GOOGLE_CLIENT_SECRET as string | undefined;
  const origin = request.headers.get("Origin") || url.origin;
  const redirectUri = `${origin}/auth/google/callback`;

  if (!clientId || !clientSecret) {
    return new Response("Missing Google OAuth client credentials on server", {
      status: 500,
    });
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok) {
    return new Response(
      `Token exchange failed: ${JSON.stringify(tokenData)}`,
      { status: 500 },
    );
  }

  const tokenObj = tokenData as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const expiresAt = tokenObj.expires_in
    ? Date.now() + Number(tokenObj.expires_in) * 1000
    : undefined;

  // Reuse an existing session if present; otherwise create a new one
  const cookieHeader = request.headers.get("cookie") || "";
  const m = cookieHeader.split(";").map((s) => s.trim()).find((s) => s.startsWith("session_id="));
  const existingSessionId = m ? m.split("=")[1] : null;

  let previous: any = null;
  if (existingSessionId) {
    const prevRaw = await (env as any).AUTH_TOKENS.get(`session:${existingSessionId}`);
    previous = prevRaw ? JSON.parse(prevRaw) : null;
  }

  // If Google did not return a refresh_token (common after the first consent),
  // preserve the existing refresh_token so future refreshes continue to work.
  const store = {
    access_token: tokenObj.access_token,
    refresh_token: tokenObj.refresh_token || previous?.refresh_token,
    expires_in: tokenObj.expires_in,
    expires_at: expiresAt,
  };

  const sessionId = existingSessionId || crypto.randomUUID();
  await (env as any).AUTH_TOKENS.put(`session:${sessionId}`, JSON.stringify(store));

  const host = request.headers.get("host") || "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  // Persist cookie for 30 days; Lax ensures it is sent on same-site navigations and refreshes
  const sessionCookie = `session_id=${sessionId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${
    isLocal ? "" : "; Secure"
  }`;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Signed in</title></head><body><script>
    try {
      if (window.opener) {
        window.opener.postMessage({ type: 'google_oauth_server', success: true }, '*');
      } else {
        // If opened in same tab, navigate back to origin to ensure cookies are set and UI refreshes
        window.location.href = '${origin}';
      }
    } catch (e) {}
    setTimeout(() => { try { window.close(); } catch (e) {} }, 200);
  </script>
  <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, 'Helvetica Neue', Arial; padding: 16px;">
    Signed in. You may close this window.
  </div>
  </body></html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html", "Set-Cookie": sessionCookie },
  });
}

/**
 * Handle API routes (/api/*)
 */
async function handleApiRoutes(request: Request, env: Env) {
  const url = new URL(request.url);

  if (url.pathname === "/api/session") return handleSession(env, request);
  if (url.pathname === "/api/session/probe" && request.method === "GET") {
    return handleSessionProbe(env, request);
  }
  if (url.pathname === "/api/session/signout" && request.method === "POST") {
    // convenience route to trigger sign-out from chat
    const { handleSessionSignOut } = await import("./routes");
    return handleSessionSignOut(env, request);
  }

  if (url.pathname === "/api/calendar/list" && request.method === "POST") {
    return handleCalendarList(env, request);
  }
  if (url.pathname === "/api/calendar/create" && request.method === "POST") {
    return handleCalendarCreate(env, request);
  }
  if (url.pathname === "/api/calendar/delete" && request.method === "POST") {
    return handleCalendarDelete(env, request);
  }
  if (url.pathname === "/api/calendar/update" && request.method === "POST") {
    return handleCalendarUpdate(env, request);
  }

  return null;
}

/**
 * Handle agent routing
 */
async function handleAgentRoutes(request: Request, env: Env) {
  const url = new URL(request.url);
  const sessionId = extractSessionId(request);

  // Derive a canonical Durable Object name per-user
  const cookie = request.headers.get("cookie") || "";
  const anonMatch = cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("anon_id="));
  let anonId = anonMatch ? anonMatch.split("=")[1] : null;
  let setAnonCookie = false;
  if (!sessionId && !anonId) {
    anonId = crypto.randomUUID();
    setAnonCookie = true;
  }
  const canonicalName = sessionId ? `sess-${sessionId}` : `anon-${anonId}`;

  // Force the agent request path to use the canonical name to prevent cross-user access
  if (url.pathname.startsWith("/agents/chat")) {
    url.pathname = `/agents/chat/${canonicalName}`;
  }

  // Inject access token if present for this session
  let accessToken: string | null = null;
  if (sessionId) {
    accessToken = await getAccessTokenForSession(env, sessionId);
  }

  const rewritten = new Request(url.toString(), request);
  const resp = await routeAgentRequest(
    rewritten,
    accessToken ? { ...env, accessToken } : env
  );

  if (setAnonCookie && resp) {
    const host = request.headers.get("host") || "";
    const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
    const cookie = `anon_id=${anonId}; Path=/; SameSite=Lax${isLocal ? "" : "; Secure"}`;
    const out = new Response(resp.body, resp);
    out.headers.append("Set-Cookie", cookie);
    return out;
  }

  return resp;
}

/**
 * Worker entry point
 */
export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/google-client-id") return handleGoogleClientId(env);
    if (url.pathname === "/auth/google/start")
      return handleGoogleAuthStart(request, env);
    if (url.pathname === "/auth/google/callback")
      return handleGoogleAuthCallback(request, env);

    const apiResponse = await handleApiRoutes(request, env);
    if (apiResponse) return apiResponse;

    const agentResponse = await handleAgentRoutes(request, env);
    if (agentResponse) return agentResponse;

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
