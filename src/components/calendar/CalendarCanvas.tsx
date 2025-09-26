import { useEffect, useState } from "react";
import type { CalendarEvent } from "../../lib/googleCalendar";
import { Button } from "../button/Button";
import { Select } from "../select/Select";
import { Card } from "../card/Card";
import { ArrowClockwise } from "@phosphor-icons/react";

enum ViewType {
  TODAY = "Today",
  WEEK = "Week",
  MONTH = "Month"
}

interface CalendarCanvasProps {
  accessToken?: string;
}

export default function CalendarCanvas({ accessToken }: CalendarCanvasProps) {
  const [view, setView] = useState<ViewType>(ViewType.TODAY);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  const deleteEvent = async (eventId: string) => {
    if (!accessToken) return;

    setDeletingEventId(eventId);
    try {
      const res = await fetch("/api/calendar/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken,
          eventId,
          calendarId: "primary" // Explicitly set to primary calendar
        })
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Failed to delete event: ${errorText}`);
      }

      // Refresh events after successful deletion
      const { timeMin, timeMax } = getDateRange(view, currentDate);
      fetchEvents(timeMin, timeMax);
    } catch (error) {
      console.error("Failed to delete event:", error);
      setError(
        `Failed to delete event: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    } finally {
      setDeletingEventId(null);
    }
  };

  const fetchEvents = async (timeMin: string, timeMax: string) => {
    if (!accessToken) return;

    setIsLoading(true);
    try {
      const res = await fetch("/api/calendar/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken,
          timeMin,
          timeMax,
          maxResults: 100
        })
      });
      const data = (await res.json()) as CalendarEvent[];
      setEvents(data || []);
    } catch (error) {
      console.error("Failed to fetch events:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const refreshEvents = () => {
    const { timeMin, timeMax } = getDateRange(view, currentDate);
    fetchEvents(timeMin, timeMax);
  };

  const getDateRange = (
    view: ViewType,
    date: Date
  ): { timeMin: string; timeMax: string } => {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    switch (view) {
      case ViewType.TODAY: {
        const endOfDay = new Date(date);
        endOfDay.setHours(23, 59, 59, 999);
        return {
          timeMin: startOfDay.toISOString(),
          timeMax: endOfDay.toISOString()
        };
      }
      case ViewType.WEEK: {
        const startOfWeek = new Date(startOfDay);
        const dayOfWeek = startOfWeek.getDay();
        startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(endOfWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);

        return {
          timeMin: startOfWeek.toISOString(),
          timeMax: endOfWeek.toISOString()
        };
      }
      case ViewType.MONTH: {
        const startOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
        const endOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0);
        endOfMonth.setHours(23, 59, 59, 999);

        return {
          timeMin: startOfMonth.toISOString(),
          timeMax: endOfMonth.toISOString()
        };
      }
    }
  };

  useEffect(() => {
    const { timeMin, timeMax } = getDateRange(view, currentDate);
    fetchEvents(timeMin, timeMax);
  }, [accessToken, view, currentDate]);

  const navigateDate = (direction: "prev" | "next") => {
    const newDate = new Date(currentDate);

    switch (view) {
      case ViewType.TODAY:
        newDate.setDate(newDate.getDate() + (direction === "next" ? 1 : -1));
        break;
      case ViewType.WEEK:
        newDate.setDate(newDate.getDate() + (direction === "next" ? 7 : -7));
        break;
      case ViewType.MONTH:
        newDate.setMonth(newDate.getMonth() + (direction === "next" ? 1 : -1));
        break;
    }

    setCurrentDate(newDate);
  };

  const formatDateHeader = (): string => {
    const options: Intl.DateTimeFormatOptions = {
      timeZone: "America/New_York"
    };

    switch (view) {
      case ViewType.TODAY:
        return currentDate.toLocaleDateString("en-US", {
          ...options,
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric"
        });
      case ViewType.WEEK: {
        const startOfWeek = new Date(currentDate);
        const dayOfWeek = startOfWeek.getDay();
        startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(endOfWeek.getDate() + 6);

        return `${startOfWeek.toLocaleDateString("en-US", { ...options, month: "short", day: "numeric" })} - ${endOfWeek.toLocaleDateString("en-US", { ...options, month: "short", day: "numeric", year: "numeric" })}`;
      }
      case ViewType.MONTH:
        return currentDate.toLocaleDateString("en-US", {
          ...options,
          year: "numeric",
          month: "long"
        });
    }
  };

  const formatEventTime = (event: CalendarEvent): string => {
    const startDateTime = event.start?.dateTime;
    const endDateTime = event.end?.dateTime;

    if (!startDateTime || !endDateTime) {
      return "All day";
    }

    const start = new Date(startDateTime);
    const end = new Date(endDateTime);

    const startTime = start.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/New_York"
    });

    const endTime = end.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/New_York"
    });

    return `${startTime} - ${endTime}`;
  };

  const groupEventsByDate = (events: CalendarEvent[]) => {
    const grouped: { [date: string]: CalendarEvent[] } = {};

    events.forEach((event) => {
      const eventDate = event.start?.dateTime || event.start?.date;
      if (!eventDate) return;

      const date = new Date(eventDate);
      const dateKey = date.toDateString();

      if (!grouped[dateKey]) {
        grouped[dateKey] = [];
      }
      grouped[dateKey].push(event);
    });

    // Sort events within each day by time
    Object.keys(grouped).forEach((dateKey) => {
      grouped[dateKey].sort((a, b) => {
        const timeA = a.start?.dateTime || a.start?.date || "";
        const timeB = b.start?.dateTime || b.start?.date || "";
        return timeA.localeCompare(timeB);
      });
    });

    return grouped;
  };

  const renderTodayView = () => {
    const todayEvents = events.filter((event) => {
      const eventDate = event.start?.dateTime || event.start?.date;
      if (!eventDate) return false;

      const eventDay = new Date(eventDate).toDateString();
      return eventDay === currentDate.toDateString();
    });

    return (
      <div className="space-y-3">
        {todayEvents.length === 0 ? (
          <div className="text-center py-8 text-neutral-400 dark:text-neutral-500">No events today</div>
        ) : (
          todayEvents.map((event, index) => (
            <Card key={event.id || index} className="p-3">
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <h3 className="font-medium text-neutral-900 dark:text-neutral-100">
                    {event.summary || "Untitled Event"}
                  </h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-300 mt-1">
                    {formatEventTime(event)}
                  </p>
                  {event.location && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      📍 {event.location}
                    </p>
                  )}
                </div>
                {event.id && (
                  <button
                    onClick={() => deleteEvent(event.id!)}
                    disabled={deletingEventId === event.id}
                    className="ml-2 p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={
                      deletingEventId === event.id
                        ? "Deleting..."
                        : "Delete event"
                    }
                  >
                    {deletingEventId === event.id ? "⏳" : "🗑️"}
                  </button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    );
  };

  const renderWeekView = () => {
    const groupedEvents = groupEventsByDate(events);
    const startOfWeek = new Date(currentDate);
    const dayOfWeek = startOfWeek.getDay();
    startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);

    const weekDays = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(startOfWeek);
      day.setDate(startOfWeek.getDate() + i);
      weekDays.push(day);
    }

    return (
      <div className="grid grid-cols-7 gap-2">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <div
            key={day}
            className="text-center font-medium text-neutral-700 dark:text-neutral-200 py-2 text-sm"
          >
            {day}
          </div>
        ))}
        {weekDays.map((day) => {
          const dayEvents = groupedEvents[day.toDateString()] || [];
          const isToday = day.toDateString() === new Date().toDateString();

          return (
            <div
              key={day.toDateString()}
              className="min-h-[140px] border border-neutral-200 dark:border-neutral-700 rounded p-2"
            >
              <div
                className={`text-sm mb-2 ${isToday ? "font-bold text-blue-400" : "text-neutral-600 dark:text-neutral-300"}`}
              >
                {day.getDate()}
              </div>
              <div className="space-y-1">
                {dayEvents.slice(0, 3).map((event, index) => (
                  <div
                    key={event.id || index}
                    className="text-xs bg-blue-500/20 text-blue-300 p-1 rounded truncate"
                  >
                    {event.summary || "Untitled"}
                  </div>
                ))}
                {dayEvents.length > 3 && (
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    +{dayEvents.length - 3} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderMonthView = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOfCalendar = new Date(firstDay);
    startOfCalendar.setDate(startOfCalendar.getDate() - firstDay.getDay());

    const groupedEvents = groupEventsByDate(events);
    const calendarDays = [];

    for (let i = 0; i < 42; i++) {
      // 6 weeks * 7 days
      const day = new Date(startOfCalendar);
      day.setDate(startOfCalendar.getDate() + i);
      calendarDays.push(day);
    }

    return (
      <div className="grid grid-cols-7 gap-1">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <div
            key={day}
            className="text-center font-medium text-neutral-700 dark:text-neutral-200 py-2 text-sm"
          >
            {day}
          </div>
        ))}
        {calendarDays.map((day) => {
          const dayEvents = groupedEvents[day.toDateString()] || [];
          const isCurrentMonth = day.getMonth() === month;
          const isToday = day.toDateString() === new Date().toDateString();

          return (
            <div
              key={day.toDateString()}
              className={`min-h-[100px] border border-neutral-100 dark:border-neutral-800 p-1 ${isCurrentMonth ? "bg-neutral-50 dark:bg-neutral-900/50" : "bg-neutral-100/50 dark:bg-neutral-950/30"}`}
            >
              <div
                className={`text-xs mb-1 ${isToday ? "font-bold text-blue-400" : isCurrentMonth ? "text-neutral-700 dark:text-neutral-200" : "text-neutral-400 dark:text-neutral-600"}`}
              >
                {day.getDate()}
              </div>
              <div className="space-y-0.5">
                {dayEvents.slice(0, 2).map((event, index) => (
                  <div
                    key={event.id || index}
                    className="text-xs bg-blue-500/20 text-blue-300 px-1 rounded truncate"
                  >
                    {event.summary || "Untitled"}
                  </div>
                ))}
                {dayEvents.length > 2 && (
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    +{dayEvents.length - 2}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  if (!accessToken) {
    return (
      <Card className="p-6 text-center">
        <p className="text-neutral-500 dark:text-neutral-400">
          Please sign in to Google to view your calendar
        </p>
      </Card>
    );
  }

  return (
    <div className="w-full space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-2">
          <Button
            onClick={() => navigateDate("prev")}
            className="px-3 py-1 text-sm"
            variant="secondary"
          >
            ←
          </Button>
          <Button
            onClick={() => navigateDate("next")}
            className="px-3 py-1 text-sm"
            variant="secondary"
          >
            →
          </Button>
        </div>

        <div className="flex-1 text-center">
          <h2 className="text-lg font-medium text-neutral-900 dark:text-neutral-100">
            {formatDateHeader()}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={view}
            setValue={(value: string) => setView(value as ViewType)}
            options={[
              { value: ViewType.TODAY },
              { value: ViewType.WEEK },
              { value: ViewType.MONTH }
            ]}
          />
          <Button
            onClick={refreshEvents}
            className="px-2 py-1 text-sm"
            variant="secondary"
          >
            <ArrowClockwise size={16} />
          </Button>
        </div>
      </div>

      {/* Calendar Content */}
      <Card className="p-4 min-h-[400px]">
        {error && (
          <div className="bg-red-500/20 text-red-300 p-3 rounded mb-4 text-sm">
            {error}
            <button
              onClick={() => setError(null)}
              className="float-right text-red-300 hover:text-red-500 dark:text-red-200 dark:hover:text-red-100"
            >
              ✕
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-neutral-500 dark:text-neutral-400">Loading events...</div>
          </div>
        ) : (
          <>
            {view === ViewType.TODAY && renderTodayView()}
            {view === ViewType.WEEK && renderWeekView()}
            {view === ViewType.MONTH && renderMonthView()}
          </>
        )}
      </Card>

      {/* Summary */}
      <div className="text-sm text-neutral-500 dark:text-neutral-400 text-center">
        {events.length} event{events.length !== 1 ? "s" : ""} in {view} view
      </div>
    </div>
  );
}
