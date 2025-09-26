# TalkToCalendar

A Google Calendar assistant built on Cloudflare Workers, Durable Objects, and Gemini. Users authenticate with Google OAuth directly in the chat interface. The system maintains token security by keeping access tokens server-side only.

**Technical Stack:**

- Backend: Cloudflare Workers + Durable Objects + KV storage
- AI: Google Gemini 2.5 Flash via AI SDK
- Auth: Google OAuth 2.0 with PKCE
- Frontend: React with WebSocket streaming
- Calendar: Google Calendar REST API

**Security Model:**

- Access tokens stored in Workers KV, never sent to client or AI model
- Per-user chat isolation via canonical Durable Object naming
- HttpOnly session cookies with SameSite protection
- Token refresh handled server-side with automatic KV updatesalendar — Cloudflare Agents + Gemini + Google Calendar

This project is a complete AI chat app that runs on Cloudflare Workers + Durable Objects, uses the Cloudflare Agents SDK for tool calling, integrates Google OAuth and the Google Calendar REST API, and talks to Gemini via the AI SDK. The assistant authenticates inside the chat, keeps tokens server-side, and never exposes access tokens to the model or the client.

Key highlights

- Inline Google sign-in from the chat; auto-resumes the user’s last request after OAuth.
- Token-safe tools: access tokens live in Workers KV and are captured server-side in tool closures only.
- Per-user isolation using a canonical Durable Object name per session/anonymous user.
- iMessage-like UI with glassmorphism and compact tool UI (JSON hidden by default).
- Defaults “get my schedule” to today’s agenda using the user’s timezone metadata.

---

## Architecture

**Request Flow:**

```
Browser → CF Worker → Durable Object → Gemini API
                  ↓
                KV Store ← Google OAuth/Calendar APIs
```

**Component Interaction:**

```mermaid
graph TB
    UI[React UI] --> Worker[CF Worker]
    Worker --> DO[Durable Object Chat]
    Worker --> KV[(KV Store)]
    DO --> Gemini[Gemini API]
    Worker --> Google[Google APIs]

    subgraph "User Session Flow"
        Login[OAuth Login] --> Token[Access Token]
        Token --> KV
        KV --> Refresh[Auto Refresh]
    end
```

**Authentication Flow:**

1. User sends "get my schedule" → tool requires auth
2. System returns Google login URL via tool response
3. UI opens OAuth popup → user consents → callback with auth code
4. Worker exchanges code for access/refresh tokens → stores in KV
5. Popup closes, UI auto-retries original request with server-side token

---

## Implementation Details

**Core Components:**

- `src/chat-agent.ts`: Cloudflare Agents SDK implementation with Gemini integration
- `src/server/auth.ts`: Google OAuth 2.0 flow with token persistence
- `src/server/api.ts`: REST API routing for session and calendar operations
- `src/server/agent.ts`: Per-user Durable Object isolation and request routing
- `src/mcp/calendar-tools.ts`: Calendar tools with server-side token injection
- `src/lib/googleCalendar.ts`: Google Calendar REST API client

**Token Security:**

- Access tokens captured in tool closures from Worker environment
- Tools never receive tokens as parameters or return them in responses
- KV storage format: `session:${sessionId}` → `{access_token, refresh_token, expires_at}`
- Automatic token refresh before expiration

**Per-User Isolation:**

- Authenticated users: `sess-${sessionId}` Durable Object naming
- Anonymous users: `anon-${uuid}` Durable Object naming
- Session cookies prevent cross-user access to chat history

---

## Setup

**Prerequisites:**

- Cloudflare account with Wrangler CLI
- Google Cloud project with OAuth 2.0 credentials

**Environment Variables:**

```bash
# .dev.vars (local development)
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key
```

**Local Development:**

```bash
npm install
npm start
```

**Production Deployment:**

```bash
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put GOOGLE_GENERATIVE_AI_API_KEY
npm run deploy
```

**Required Bindings (wrangler.jsonc):**

- KV namespace: `AUTH_TOKENS`
- Durable Object: `Chat`

---

## File Structure

```
src/
├── app.tsx                 # React UI with WebSocket chat
├── chat-agent.ts          # Agents SDK + Gemini integration
├── server.ts              # Worker entry point
├── server/
│   ├── auth.ts            # OAuth flow implementation
│   ├── api.ts             # REST API routing
│   ├── agent.ts           # DO isolation logic
│   └── types.ts           # Shared server types
├── mcp/
│   └── calendar-tools.ts  # Token-safe calendar tools
├── lib/
│   └── googleCalendar.ts  # Calendar REST API client
└── components/            # React components
```

## API Endpoints

**Authentication:**

- `GET /auth/google/start` - Initiate OAuth flow
- `GET /auth/google/callback` - Handle OAuth callback
- `GET /api/session` - Get session status
- `POST /api/session/signout` - Clear session

**Calendar (requires auth):**

- `POST /api/calendar/list` - List events
- `POST /api/calendar/create` - Create event
- `POST /api/calendar/update` - Update event
- `POST /api/calendar/delete` - Delete event

**Agent:**

- `WebSocket /agents/chat/{session_id}` - Chat with AI

---

## Key Technical Features

**Agent System:**

- Uses Cloudflare Agents SDK for structured tool calling
- Gemini 2.5 Flash for natural language processing
- Streaming responses via AI SDK
- Timezone-aware date inference ("get my schedule" defaults to today)

**Security Implementation:**

- OAuth tokens stored in Workers KV, never exposed to client or LLM
- Per-user Durable Objects prevent chat history leakage
- CSRF protection via SameSite cookies
- Automatic token refresh with fallback to stored refresh_token

**User Experience:**

- Inline authentication without leaving chat interface
- Auto-resume after OAuth completion
- Compact tool UI (JSON details hidden by default)
- Real-time calendar integration

## Testing

```bash
npm test  # Runs Vitest with Workers runtime
```

Built for Cloudflare's edge computing platform, demonstrating practical AI agent architecture with real-world OAuth integration.
