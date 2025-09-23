
import { routeAgentRequest } from "agents";
import { handleSession, handleSessionProbe, handleCalendarList, handleCalendarCreate, handleCalendarDelete, handleCalendarUpdate } from "./routes";


export * from "./chat-agent"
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

    // --------------------
    // Dispatcher
    // --------------------

    if (url.pathname === "/api/session") return handleSession(env, request);
    if (url.pathname === "/api/session/probe" && request.method === "GET")
      return handleSessionProbe(env, request);

    if (url.pathname === "/api/calendar/list" && request.method === "POST")
      return handleCalendarList(env, request);
    if (url.pathname === "/api/calendar/create" && request.method === "POST")
      return handleCalendarCreate(env, request);
    if (url.pathname === "/api/calendar/delete" && request.method === "POST")
      return handleCalendarDelete(env, request);
    if (url.pathname === "/api/calendar/update" && request.method === "POST")
      return handleCalendarUpdate(env, request);

    return (
      // Route the request to our agent or return 404 if not found
      (await routeAgentRequest(request, env)) ||
      new Response("Not found", { status: 404 })
    );
  }
} satisfies ExportedHandler<Env>;