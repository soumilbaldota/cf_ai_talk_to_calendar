import { useEffect, useState } from 'react';
import type { CalendarEvent } from '../../lib/googleCalendar';

export default function CalendarBrowser({ accessToken }: { accessToken?: string }) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchEvents = async () => {
    setLoading(true);
    const res = await fetch('/api/calendar/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken })
    });
  const data = (await res.json()) as CalendarEvent[];
  setEvents(data || []);
    setLoading(false);
  };

  useEffect(() => {
    if (accessToken) fetchEvents();
  }, [accessToken]);

  const createTestEvent = async () => {
    const res = await fetch('/api/calendar/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken, event: { summary: 'Test Event', start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } } })
    });
    await res.json();
    fetchEvents();
  };

  const deleteEvent = async (id: string) => {
    await fetch('/api/calendar/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken, eventId: id })
    });
    fetchEvents();
  };

  return (
    <div>
      <div className="flex gap-2 mb-2">
        <button className="px-2 py-1 bg-green-600 text-white rounded" onClick={fetchEvents}>{loading ? 'Loading...' : 'Refresh'}</button>
        <button className="px-2 py-1 bg-sky-600 text-white rounded" onClick={createTestEvent}>Create test event</button>
      </div>
      <ul>
        {events.map((e) => (
          <li key={e.id} className="mb-2 border p-2 rounded">
            <div className="font-semibold">{e.summary}</div>
            <div className="text-sm">{e.start?.dateTime || e.start?.date}</div>
            <div className="flex gap-2 mt-2">
              <button onClick={() => deleteEvent(e.id)} className="px-2 py-1 bg-red-600 text-white rounded">Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
