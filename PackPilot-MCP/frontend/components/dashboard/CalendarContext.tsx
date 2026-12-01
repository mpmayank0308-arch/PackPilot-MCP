"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock3, RefreshCw } from "lucide-react";
import { apiGet, apiUrl } from "../../lib/api";
import { formatDate, getErrorMessage } from "../../lib/utils";
import type { CalendarEvent } from "../../types";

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
}: {
  compact?: boolean;
  refreshKey?: number;
}) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [scopes, setScopes] = useState<string[]>([]);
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
      setScopes(Array.isArray(statusResult.value.scopes) ? statusResult.value.scopes : []);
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
  }, [loadCalendar, refreshKey]);

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">MCP SOURCE · GOOGLE CALENDAR</p>
          <h2 className="panel-title">Calendar schedule</h2>
          <p className="panel-subtitle">Calendar connection and events reported by the existing API.</p>
        </div>
        <div className="header-actions">
          <span className={`status-pill ${status === "connected" ? "status-success" : "status-neutral"}`}>
            <span className={status === "connected" ? "integration-status-dot status-connected" : "integration-status-dot status-unknown"} />
            {status ? status.replaceAll("_", " ") : "Checking"}
          </span>
          <button className="ghost-button button-small" onClick={() => void loadCalendar()} disabled={loading} aria-label="Refresh calendar data">
            <RefreshCw size={13} />
          </button>
          {configured && (
            <a className="secondary-button button-small" href={apiUrl("/calendar/connect")}>
              {status === "connected" ? "Reconnect Google Calendar" : "Connect Google Calendar"}
            </a>
          )}
        </div>
      </div>
      <p className="source-reference">
        {scopes.length > 0
          ? `Google access requested: ${scopes.join(", ")}.`
          : configured
            ? "Calendar is not connected."
            : "Configure the Google OAuth environment settings to enable Calendar."}
      </p>
      {loading && <p className="muted spacer-top">Loading calendar events…</p>}
      {error && <p className="error-text spacer-top">{error}</p>}
      {!loading && !error && events.length === 0 && (
        <div className="empty-state">
          <div>
            <div className="empty-state-icon"><CalendarDays size={18} /></div>
            <p>{status === "not_connected" ? "Calendar is not connected and no events are available." : "No calendar events were returned by the API."}</p>
          </div>
        </div>
      )}
      {!loading && !error && events.length > 0 && (
        <div className="list-stack spacer-top">
          {(compact ? events.slice(0, 3) : events).map((event, index) => (
            <div className="list-row" key={`${event.title ?? "event"}-${index}`}>
              <div className="list-row-main">
                <span className="stat-icon"><Clock3 size={14} /></span>
                <div>
                  <p className="list-row-title">{event.title || "Untitled calendar event"}</p>
                  <p className="list-row-detail">
                    {event.start_time ? `${formatDate(event.start_time)}${formatTime(event.start_time)}` : "Time not provided"}
                    {event.end_time ? ` – ${formatTime(event.end_time)}` : ""}
                    {event.description ? ` · ${event.description}` : ""}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `, ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date)}`;
}
