# Smart Calendar Planning Agent

An intelligent AI assistant that combines Google Calendar management with advanced planning capabilities. Built on Cloudflare Workers with secure OAuth integration, this agent helps you manage your schedule, plan trips, optimize meeting times, and much more.

## 🚀 Agent Capabilities

**📅 Calendar Management**
- View, create, update, and cancel Google Calendar events
- Smart scheduling with conflict detection
- Timezone-aware date parsing ("get my schedule today")
- Automatic event optimization and suggestions

**🎯 Advanced Planning**
- **Trip Planning**: Multi-day itineraries, travel logistics, booking coordination
- **Flight Planning**: Departure timing, connection optimization, travel preparation
- **Commute Optimization**: Route planning, timing analysis, traffic considerations
- **Concert/Event Planning**: Venue logistics, timing coordination, preparation checklists
- **Schedule Optimization**: Find optimal meeting times, resolve conflicts, maximize productivity

**🔒 Security Features**
- Secure Google OAuth 2.0 integration with PKCE
- Server-side token storage (never exposed to client or AI)
- Per-user chat isolation via Durable Objects
- Automatic token refresh and session management

**💬 Natural Interaction**
- Conversational calendar management ("cancel my 2pm meeting")
- Context-aware responses using your timezone and preferences
- Streaming responses for real-time interaction
- Inline authentication without leaving the chat interface

## 💡 Example Use Cases

**"Get my schedule for this week"** → Displays all upcoming events with smart conflict detection

**"Plan a weekend trip to Portland"** → Creates detailed itinerary with travel logistics, accommodations, and activities

**"Find the best time for a 1-hour team meeting next week"** → Analyzes everyone's calendars and suggests optimal meeting slots

**"I have a flight to NYC at 6pm, help me plan my day"** → Schedules prep time, travel to airport, and optimizes your schedule around departure

**"Schedule a date night for Friday"** → Suggests activities, makes reservations, and blocks calendar time

**"Cancel my 2pm meeting and reschedule for next Tuesday"** → Handles calendar updates and sends notifications

## Technical Stack

- **Backend**: Cloudflare Workers + Durable Objects + KV storage
- **AI**: Google Gemini 2.5 Flash via AI SDK  
- **Auth**: Google OAuth 2.0 with PKCE
- **Frontend**: React with WebSocket streaming
- **Calendar**: Google Calendar REST API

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

## 🛠️ Setup & Configuration

### Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up) with Workers enabled
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/) installed and authenticated
- [Google Cloud Console project](https://console.cloud.google.com/) with OAuth 2.0 credentials

### 1. Google Cloud Setup

1. **Create OAuth 2.0 Credentials:**
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Enable the Google Calendar API and Google+ API
   - Create OAuth 2.0 client ID (Web application)
   - Add your domain to authorized origins
   - Add your callback URL: `https://your-domain.workers.dev/auth/google/callback`

2. **Get your Gemini API Key:**
   - Visit [Google AI Studio](https://aistudio.google.com/app/apikey)
   - Create a new API key for Gemini

### 2. Cloudflare Setup

1. **Create KV Namespace:**
   ```bash
   wrangler kv:namespace create AUTH_TOKENS
   ```

2. **Update wrangler.jsonc with your KV namespace ID:**
   ```jsonc
   {
     "kv_namespaces": [
       {
         "binding": "AUTH_TOKENS",
         "id": "your_kv_namespace_id_here"
       }
     ]
   }
   ```

### 3. Environment Variables

**For Local Development (.dev.vars):**
```bash
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key
```

**For Production (using wrangler secrets):**
```bash
# Set production secrets
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put GOOGLE_GENERATIVE_AI_API_KEY

# Set public variables
wrangler secret put GOOGLE_CLIENT_ID  # or add to wrangler.jsonc vars
```

### 4. Required wrangler.jsonc Configuration

Your `wrangler.jsonc` should include these bindings:

```jsonc
{
  "name": "your-app-name",
  "ai": {
    "binding": "AI"
  },
  "durable_objects": {
    "bindings": [
      {
        "name": "Chat",
        "class_name": "Chat"
      },
      {
        "name": "PlanningAgent", 
        "class_name": "PlanningAgent"
      }
    ]
  },
  "kv_namespaces": [
    {
      "binding": "AUTH_TOKENS",
      "id": "your_kv_namespace_id_here"
    }
  ],
  "migrations": [
    {
      "tag": "v1",
      "new_sqlite_classes": ["Chat", "PlanningAgent"]
    }
  ]
}
```

### 5. Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

### 6. Production Deployment

```bash
# Deploy to Cloudflare Workers
npm run deploy

# Or deploy with wrangler directly
wrangler deploy
```

### 7. Verification

After deployment, test these endpoints:
- `GET /api/session` - Should return session status
- Visit your Worker URL - Should show the chat interface
- Try "get my schedule" - Should prompt for Google authentication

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
