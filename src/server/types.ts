/**
 * Shared server-side types for route handlers and environment bindings.
 */
export type KV = {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
  delete: (key: string) => Promise<void>;
};

/** Minimal subset of Env used by server code. */
export type ServerEnv = Env & {
  // KV for session tokens (optional in types so raw Env is assignable; handlers will guard at runtime)
  AUTH_TOKENS?: KV;
  // Optional injected accessToken for agent routing (used when routing agent requests)
  accessToken?: string;
};

/** Utility: safe cookie parse for a single key. */
export function getCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const m = cookieHeader
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`));
  return m ? m.split("=")[1] : null;
}
