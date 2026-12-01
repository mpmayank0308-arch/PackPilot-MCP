"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock3, RefreshCw } from "lucide-react";
import { apiGet, apiUrl } from "../../lib/api";
import { formatDate, getErrorMessage } from "../../lib/utils";
import type { CalendarEvent } from "../../types";
import type { GmailBookings } from "./McpCommandCenter";

interface CalendarResponse {
  events?: CalendarEvent[];
}

interface CalendarStatusResponse {
  status?: string;
  configured?: boolean;
  scopes?: string[];
  message?: string | null;
}

export default function CalendarContext({
  compact = false,
  refreshKey = 0,
  bookings,
}: {
  compact?: boolean;
  refreshKey?: number;
  bookings?: GmailBookings;
}) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [gmailBookings, setGmailBookings] = useState<GmailBookings>({flights: [], hotels: []});
  const [status, setStatus] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError("");
    const [eventsResult, statusResult] = await Promise.allSettled([
      apiGet<CalendarResponse>("/calendar/events"),
      apiGet<CalendarStatusResponse>("/calendar/status"),
    ]);
    if (eventsResult.status === "fulfilled") {
      setEvents(Array.isArray(eventsResult.value.events) ? eventsResult.value.events : []);
    } else {
      setError(getErrorMessage(eventsResult.reason, "Calendar events are unavailable."));
    }
    if (statusResult.status === "fulfilled") {
      setStatus(statusResult.value.status ?? "unknown");
      setConfigured(statusResult.value.configured === true);
    } else {
      setError((current) =>
        current
          ? `${current} Connection status is also unavailable.`
          : getErrorMessage(statusResult.reason, "Calendar connection status is unavailable."),
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadCalendar();
    const onFocus = () => { void loadCalendar(); };
    window.addEventListener("focus", onFocus);
    return () => { window.removeEventListener("focus", onFocus); };
  }, [loadCalendar, refreshKey]);

  const loadGmailBookings = useCallback(() => {
    if (bookings) return;
    void apiGet<{ status?: string }>("/gmail/status")
      .then((status) => {
        if (status.status !== "connected") {
          setGmailBookings({ flights: [], hotels: [] });
          return;
        }
        return apiGet<GmailBookings>("/gmail/bookings").then(setGmailBookings);
      })
      .catch(() => setGmailBookings({ flights: [], hotels: [] }));
  }, [bookings]);

  useEffect(() => {
    if (bookings) return;
    loadGmailBookings();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") loadGmailBookings(); }, 60_000);
    window.addEventListener("focus", loadGmailBookings);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", loadGmailBookings); };
  }, [bookings, loadGmailBookings, refreshKey]);

  const displayedBookings = bookings || gmailBookings;

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <h2 className="panel-title">Calendar schedule</h2>
          <p className="panel-subtitle">Upcoming Google Calendar events and bookings from Gmail.</p>
        </div>
        <div className="header-actions">
          {status === "connected" && <span className="status-pill status-success"><span className="integration-status-dot status-connected" />Connected</span>}
          <button className="ghost-button button-small" onClick={() => { void loadCalendar(); loadGmailBookings(); }} disabled={loading} aria-label="Refresh calendar data">
            <RefreshCw size={13} />
          </button>
          {configured && status !== "connected" && (
            <a className="secondary-button button-small" href={apiUrl("/calendar/connect")}>
              Connect
            </a>
          )}
        </div>
      </div>
      {!configured && <p className="source-reference">Configure Google OAuth to connect Calendar.</p>}
      {configured && status !== null && status !== "connected" && (
        <p className="muted spacer-top">
          Google Calendar is not connected. Gmail bookings can appear here separately. Use Connect once with the Google account that contains your events.
        </p>
      )}
      {loading && <p className="muted spacer-top">Loading calendar events…</p>}
      {error && <p className="error-text spacer-top">{error}</p>}
      {!loading && !error && status === "connected" && events.length === 0 && !displayedBookings.flights.length && !displayedBookings.hotels.length && (
        <div className="empty-state">
          <div>
            <div className="empty-state-icon"><CalendarDays size={18} /></div>
            <p>No Google Calendar events scheduled in the next 90 days.</p>
          </div>
        </div>
      )}
      {!loading && !error && status === "connected" && events.length === 0 && (displayedBookings.flights.length > 0 || displayedBookings.hotels.length > 0) && (
        <p className="muted spacer-top">No Google Calendar events scheduled in the next 90 days.</p>
      )}
      {!loading && events.length > 0 && (
        <div className="list-stack spacer-top">
          {(compact ? events.slice(0, 3) : events).map((event, index) => (
            <div className="list-row" key={`${event.title ?? "event"}-${index}`}>
              <div className="list-row-main">
                <span className="stat-icon"><Clock3 size={14} /></span>
                <div>
                  <p className="list-row-title">{event.title || "Untitled calendar event"}</p>
                  <p className="list-row-detail">
                    {event.start_time ? `${formatDate(event.start_time)}${formatTime(event.start_time) ? `, ${formatTime(event.start_time)}` : ""}` : "Time not provided"}
                    {event.end_time && formatTime(event.end_time) ? ` – ${formatTime(event.end_time)}` : ""}
                    {event.description ? ` · ${event.description}` : ""}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {(displayedBookings.flights.length || displayedBookings.hotels.length) ? <div className="list-stack spacer-top">
        {(compact ? displayedBookings.flights.slice(0, 2) : displayedBookings.flights).map((flight, index) => <div className="list-row" key={`flight-${index}`}><div className="list-row-main"><span className="stat-icon"><Clock3 size={14} /></span><div><p className="list-row-title">Flight {flight.flight_number} · {flight.airline}</p><p className="list-row-detail">{flight.departure_date || (flight.departure_time ? formatDate(flight.departure_time) : "Not Available")} · {flight.origin || "Not Available"} → {flight.destination || "Not Available"} · Gmail booking</p></div></div></div>)}
        {(compact ? displayedBookings.hotels.slice(0, 2) : displayedBookings.hotels).map((hotel, index) => <div className="list-row" key={`hotel-${index}`}><div className="list-row-main"><span className="stat-icon"><CalendarDays size={14} /></span><div><p className="list-row-title">{hotel.hotel_name}</p><p className="list-row-detail">{hotel.check_in || "Not Available"} – {hotel.check_out || "Not Available"} · Gmail booking</p></div></div></div>)}
      </div> : null}
    </section>
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}
