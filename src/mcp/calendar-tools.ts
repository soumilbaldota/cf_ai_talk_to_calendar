import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";
import {
  listEvents,
  createEvent,
  updateEvent,
  deleteEvent
} from "../lib/googleCalendar";

/**
 * Calendar tools for the AI agent that do NOT expose tokens.
 * The access token is captured from the Worker Env and never appears in tool inputs or outputs.
 */
export function createCalendarToolsForAgent(accessToken?: string | null) {
  const requireToken = () => {
    if (!accessToken) {
      // Return a clear, user-facing error that the assistant can surface
      throw new Error(
        "You're not signed in to Google yet. Please click 'Sign in with Google' or visit /auth/google/start to connect."
      );
    }
    return accessToken;
  };

  // Helper tool: returns the login URL the UI can open in a popup
  const getGoogleLoginUrl = tool({
    description:
      "Return a URL the user can open to sign into Google (opens a popup)",
    inputSchema: z.object({}),
    execute: async () => ({ url: "/auth/google/start" })
  });

  const getCalendarEvents = tool({
    description: "List events from the user's Google Calendar.",
    inputSchema: z.object({
      calendarId: z.string().optional(),
      timeMin: z.string().optional(),
      timeMax: z.string().optional(),
      maxResults: z.number().optional()
    }),
    execute: async ({ calendarId, timeMin, timeMax, maxResults }) => {
      const token = requireToken();
      const events = await listEvents({
        accessToken: token,
        calendarId,
        timeMin,
        timeMax,
        maxResults
      });
      return events;
    }
  });

  const createCalendarEvent = tool({
    description: "Create an event in the user's Google Calendar.",
    inputSchema: z.object({
      calendarId: z.string().optional(),
      summary: z.string().optional(),
      description: z.string().optional(),
      start: z.object({
        dateTime: z.string().optional(),
        date: z.string().optional(),
        timeZone: z.string().optional()
      }),
      end: z.object({
        dateTime: z.string().optional(),
        date: z.string().optional(),
        timeZone: z.string().optional()
      })
    }),
    execute: async ({ calendarId, summary, description, start, end }) => {
      const token = requireToken();
      return await createEvent({
        accessToken: token,
        calendarId,
        event: { summary, description, start, end }
      });
    }
  });

  const moveCalendarEvent = tool({
    description: "Move (update) an event's time in the user's Google Calendar.",
    inputSchema: z.object({
      calendarId: z.string().optional(),
      eventId: z.string(),
      newStart: z.object({
        dateTime: z.string().optional(),
        date: z.string().optional(),
        timeZone: z.string().optional()
      }),
      newEnd: z.object({
        dateTime: z.string().optional(),
        date: z.string().optional(),
        timeZone: z.string().optional()
      })
    }),
    execute: async ({ calendarId, eventId, newStart, newEnd }) => {
      const token = requireToken();
      return await updateEvent({
        accessToken: token,
        calendarId,
        eventId,
        patch: { start: newStart, end: newEnd }
      });
    }
  });

  const cancelCalendarEvent = tool({
    description: "Cancel (delete) an event from the user's Google Calendar.",
    inputSchema: z.object({
      calendarId: z.string().optional(),
      eventId: z.string()
    }),
    execute: async ({ calendarId, eventId }) => {
      const token = requireToken();
      const result = await deleteEvent({
        accessToken: token,
        calendarId,
        eventId
      });
      return result;
    }
  });

  return {
    getGoogleLoginUrl,
    getCalendarEvents,
    createCalendarEvent,
    moveCalendarEvent,
    cancelCalendarEvent
  } satisfies ToolSet;
}
