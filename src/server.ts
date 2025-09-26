import {
  handleGoogleAuthCallback,
  handleGoogleAuthStart,
  handleGoogleClientId
} from "./server/auth";
import { handleApiRoutes } from "./server/api";
import { handleAgentRoutes } from "./server/agent";

export { Chat } from "./chat-agent";
export { PlanningAgent } from "./planning/planning-agent";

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
  }
} satisfies ExportedHandler<Env>;
