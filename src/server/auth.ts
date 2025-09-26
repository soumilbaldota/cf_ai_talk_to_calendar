import { getCookie } from "./types";
import type { ServerEnv } from "./types";

/**
 * Returns the Google OAuth client ID so the client can verify config.
 */
export function handleGoogleClientId(env: ServerEnv): Response {
  return Response.json({ clientId: env.GOOGLE_CLIENT_ID || "" });
}

/**
 * Starts the Google OAuth flow by redirecting to the consent screen.
 * If a refresh token already exists for the current session, avoids forcing consent
 * by using prompt=select_account.
 */
export async function handleGoogleAuthStart(
  request: Request,
  env: ServerEnv
): Promise<Response> {
  if (!env.AUTH_TOKENS)
    return new Response("AUTH_TOKENS KV not bound", { status: 500 });
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId)
    return new Response("Missing GOOGLE_CLIENT_ID", { status: 500 });

  const origin = request.headers.get("Origin") || new URL(request.url).origin;
  const redirectUri = `${origin}/auth/google/callback`;

  let prompt = "consent";
  try {
    const sessionId = getCookie(request, "session_id");
    if (sessionId) {
      const raw = await env.AUTH_TOKENS!.get(`session:${sessionId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { refresh_token?: string };
        if (parsed.refresh_token) prompt = "select_account";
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
    prompt
  });

  return Response.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}

/**
 * Handles the OAuth callback, exchanges code for tokens, persists them in KV,
 * and sets/updates the session cookie. Reuses the existing session if present and
 * preserves any previously stored refresh_token if Google does not resend it.
 */
export async function handleGoogleAuthCallback(
  request: Request,
  env: ServerEnv
): Promise<Response> {
  if (!env.AUTH_TOKENS)
    return new Response("AUTH_TOKENS KV not bound", { status: 500 });
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return new Response("Missing code", { status: 400 });

  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  const origin = request.headers.get("Origin") || url.origin;
  const redirectUri = `${origin}/auth/google/callback`;
  if (!clientId || !clientSecret) {
    return new Response("Missing Google OAuth client credentials on server", {
      status: 500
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
      grant_type: "authorization_code"
    })
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok) {
    return new Response(`Token exchange failed: ${JSON.stringify(tokenData)}`, {
      status: 500
    });
  }

  const tokenObj = tokenData as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const expiresAt = tokenObj.expires_in
    ? Date.now() + Number(tokenObj.expires_in) * 1000
    : undefined;

  const existingSessionId = getCookie(request, "session_id");
  let previous: { refresh_token?: string } | null = null;
  if (existingSessionId) {
    const prevRaw = await env.AUTH_TOKENS!.get(`session:${existingSessionId}`);
    previous = prevRaw
      ? (JSON.parse(prevRaw) as { refresh_token?: string })
      : null;
  }

  const store = {
    access_token: tokenObj.access_token,
    refresh_token: tokenObj.refresh_token || previous?.refresh_token,
    expires_in: tokenObj.expires_in,
    expires_at: expiresAt
  };

  const sessionId = existingSessionId || crypto.randomUUID();
  await env.AUTH_TOKENS!.put(`session:${sessionId}`, JSON.stringify(store));

  const host = request.headers.get("host") || "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  const sessionCookie = `session_id=${sessionId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${
    isLocal ? "" : "; Secure"
  }`;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Signed in</title></head><body><script>
    try {
      if (window.opener) {
        window.opener.postMessage({ type: 'google_oauth_server', success: true }, '*');
      } else {
        window.location.href = '${origin}';
      }
    } catch (e) {}
    setTimeout(() => { try { window.close(); } catch (e) {} }, 200);
  </script>
  <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, 'Helvetica Neue', Arial; padding: 16px;">Signed in. You may close this window.</div>
  </body></html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html", "Set-Cookie": sessionCookie }
  });
}
