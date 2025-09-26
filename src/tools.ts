/**
 * Tool definitions for the AI chat agent
 * Tools can either require human confirmation or execute automatically
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";
import {
  deleteEvent,
  listEvents,
  updateEvent,
  createEvent
} from "./lib/googleCalendar";

/**
 * Local time tool that executes automatically
 * Since it includes an execute function, it will run without user confirmation
 * This is suitable for low-risk operations that don't need oversight
 */
const getLocalTime = tool({
  description: "get the local time for a specified location",
  inputSchema: z.object({ location: z.string() }),
  execute: async ({ location }) => {
    console.log(`Getting local time for ${location}`);
    return "10am";
  }
});
/* ---------------- Google Calendar Tools ---------------- */

const getCalendarEvents = tool({
  description: "List events from the user's Google Calendar.",
  inputSchema: z.object({
    accessToken: z.string().describe("OAuth2 access token for Google APIs"),
    calendarId: z.string().optional(),
    timeMin: z.string().optional(),
    timeMax: z.string().optional(),
    maxResults: z.number().optional()
  }),
  execute: listEvents
});

const createCalendarEvent = tool({
  description:
    "Create an event in the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string(),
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
  execute: async ({
    accessToken,
    calendarId,
    summary,
    description,
    start,
    end
  }) => {
    const ev = await createEvent({
      accessToken,
      calendarId,
      event: { summary, description, start, end }
    });
    return ev;
  }
});

const moveCalendarEvent = tool({
  description:
    "Move (update) an event's time in the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string(),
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
  execute: async ({ accessToken, calendarId, eventId, newStart, newEnd }) => {
    const patched = await updateEvent({
      accessToken,
      calendarId,
      eventId,
      patch: { start: newStart, end: newEnd }
    });
    return patched;
  }
});

const cancelCalendarEvent = tool({
  description:
    "Cancel (delete) an event from the user's Google Calendar. Will use the user's session OAuth token if available.",
  inputSchema: z.object({
    accessToken: z.string(),
    calendarId: z.string().optional(),
    eventId: z.string()
  }),
  execute: deleteEvent
});

/**
 * Export basic tools (planning tools are now injected dynamically with access tokens)
 * These will be provided to the AI model to describe available capabilities
 */
export const tools = {
  getLocalTime,
  getCalendarEvents,
  createCalendarEvent,
  moveCalendarEvent,
  cancelCalendarEvent
} satisfies ToolSet;
