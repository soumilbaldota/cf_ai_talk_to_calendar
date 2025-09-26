import { routeAgentRequest } from "agents";
import { extractSessionId, getAccessTokenForSession } from "../routes";
import type { ServerEnv } from "./types";

/**
 * Routes /agents/* requests, enforcing a per-user canonical Durable Object name
 * and injecting an access token for the session when available.
 */
export async function handleAgentRoutes(
  request: Request,
  env: ServerEnv
): Promise<Response | null> {
  // No KV required directly here; token retrieval happens in routes.getAccessTokenForSession
  const url = new URL(request.url);
  const sessionId = extractSessionId(request);

  // Determine anonymous id cookie for unauthenticated sessions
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

  // Route chat agent to canonical DO path
  if (url.pathname.startsWith("/agents/chat")) {
    url.pathname = `/agents/chat/${canonicalName}`;
  }

  // Route planning agent to canonical DO path
  if (url.pathname.startsWith("/agents/planning")) {
    url.pathname = `/agents/planning/${canonicalName}`;
  }

  // Inject an up-to-date access token when present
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
    const anonCookie = `anon_id=${anonId}; Path=/; SameSite=Lax${isLocal ? "" : "; Secure"}`;
    const out = new Response(resp.body, resp);
    out.headers.append("Set-Cookie", anonCookie);
    return out;
  }

  return resp;
}
