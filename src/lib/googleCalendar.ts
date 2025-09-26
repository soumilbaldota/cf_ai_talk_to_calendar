export type CalendarEvent = {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  htmlLink?: string;
};

const API_BASE = "https://www.googleapis.com/calendar/v3";

async function fetchGoogle<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init?.headers || {})
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Calendar API error (${res.status}): ${text}`);
  }

  // Handle empty responses (like DELETE operations)
  const contentLength = res.headers.get("content-length");
  if (contentLength === "0" || res.status === 204) {
    return {} as T;
  }

  return res.json();
}

export async function listEvents(options: {
  accessToken: string;
  calendarId?: string;
  timeMin?: string;
  timeMax?: string;
  maxResults?: number;
}): Promise<CalendarEvent[]> {
  const calendarId = encodeURIComponent(options.calendarId || "primary");
  const qs = new URLSearchParams();
  if (options.timeMin) qs.set("timeMin", options.timeMin);
  if (options.timeMax) qs.set("timeMax", options.timeMax);
  if (options.maxResults) qs.set("maxResults", String(options.maxResults));

  const data = await fetchGoogle<{ items: CalendarEvent[] }>(
    options.accessToken,
    `/calendars/${calendarId}/events?${qs.toString()}`
  );
  return data.items || [];
}

export async function createEvent(options: {
  accessToken: string;
  calendarId?: string;
  event: Omit<Partial<CalendarEvent>, "id"> & {
    start: CalendarEvent["start"];
    end: CalendarEvent["end"];
  };
}): Promise<CalendarEvent> {
  const calendarId = encodeURIComponent(options.calendarId || "primary");
  const data = await fetchGoogle<CalendarEvent>(
    options.accessToken,
    `/calendars/${calendarId}/events`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.event)
    }
  );
  return data;
}

export async function updateEvent(options: {
  accessToken: string;
  calendarId?: string;
  eventId: string;
  patch: Partial<CalendarEvent>;
}): Promise<CalendarEvent> {
  const calendarId = encodeURIComponent(options.calendarId || "primary");
  const data = await fetchGoogle<CalendarEvent>(
    options.accessToken,
    `/calendars/${calendarId}/events/${encodeURIComponent(options.eventId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.patch)
    }
  );
  return data;
}

export async function deleteEvent(options: {
  accessToken: string;
  calendarId?: string;
  eventId: string;
}): Promise<{ success: boolean; message: string }> {
  const calendarId = encodeURIComponent(options.calendarId || "primary");

  await fetchGoogle(
    options.accessToken,
    `/calendars/${calendarId}/events/${encodeURIComponent(options.eventId)}`,
    {
      method: "DELETE"
    }
  );

  return { success: true, message: "Event successfully deleted" };
}
