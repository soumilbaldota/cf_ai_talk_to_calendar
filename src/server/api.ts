import type { ServerEnv } from "./types";
import {
  handleSession,
  handleSessionProbe,
  handleSessionSignOut,
  handleCalendarList,
  handleCalendarCreate,
  handleCalendarDelete,
  handleCalendarUpdate
} from "../routes";

/**
 * Routes /api/* requests to the appropriate handler.
 */
export async function handleApiRoutes(
  request: Request,
  env: ServerEnv
): Promise<Response | null> {
  const url = new URL(request.url);

  if (url.pathname === "/api/session") return handleSession(env, request);
  if (url.pathname === "/api/session/probe" && request.method === "GET") {
    return handleSessionProbe(env, request);
  }
  if (url.pathname === "/api/session/signout" && request.method === "POST") {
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
