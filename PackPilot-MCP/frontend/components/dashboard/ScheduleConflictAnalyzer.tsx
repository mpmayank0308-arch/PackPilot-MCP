"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Luggage,
  Plane,
  ShieldAlert,
} from "lucide-react";
import type { CalendarEvent, Trip } from "../../types";
import type { GmailBookings } from "./McpCommandCenter";
import AnimatedNumber from "../ui/AnimatedNumber";

export type ConflictSeverity = "conflict" | "pack_early" | "clear";

export interface ScheduleInsight {
  id: string;
  severity: ConflictSeverity;
  title: string;
  subtitle: string;
  reason: string;
  recommendation: string;
  actionHref?: string;
  actionLabel?: string;
  gapLabel: string;
}

interface ParsedDeparture {
  label: string;
  destination: string;
  departureMs: number;
  dateOnly: boolean;
}

function parseFlightDepartureMs(flight: GmailBookings["flights"][number]): ParsedDeparture | null {
  const label = `${flight.airline || "Flight"} ${flight.flight_number || ""}`.trim();
  const destination = flight.destination || "Destination";
  if (flight.departure_time) {
    const ms = new Date(flight.departure_time).getTime();
    if (!Number.isNaN(ms)) {
      return { label, destination, departureMs: ms, dateOnly: false };
    }
  }
  if (flight.departure_date) {
    const raw = flight.local_departure_time
      ? `${flight.departure_date} ${flight.local_departure_time}`
      : `${flight.departure_date}T09:00:00`;
    const ms = new Date(raw).getTime();
    if (!Number.isNaN(ms)) {
      return { label, destination, departureMs: ms, dateOnly: !flight.local_departure_time };
    }
  }
  return null;
}

function formatDurationGap(ms: number): string {
  const absMinutes = Math.round(Math.abs(ms) / 60_000);
  if (absMinutes < 60) return `${absMinutes}m`;
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `${days}d ${remHours}h` : `${days}d`;
  }
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatEventWindow(event: CalendarEvent): string {
  if (!event.start_time) return "Time not specified";
  const start = new Date(event.start_time);
  if (Number.isNaN(start.getTime())) return event.start_time;
  const datePart = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(start);
  const startPart = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(start);
  if (!event.end_time) return `${datePart}, ${startPart}`;
  const end = new Date(event.end_time);
  if (Number.isNaN(end.getTime())) return `${datePart}, ${startPart}`;
  const endPart = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(end);
  return `${datePart}, ${startPart} – ${endPart}`;
}

export function analyzeScheduleConflicts({
  events,
  bookings,
  trips,
}: {
  events: CalendarEvent[];
  bookings: GmailBookings;
  trips: Trip[];
}): ScheduleInsight[] {
  const insights: ScheduleInsight[] = [];

  const parsedFlights = bookings.flights
    .map(parseFlightDepartureMs)
    .filter((item): item is ParsedDeparture => item !== null);

  // 1. Check Calendar event-to-event overlaps
  const timedEvents = events
    .map((event) => {
      const startMs = event.start_time ? new Date(event.start_time).getTime() : NaN;
      const endMs = event.end_time ? new Date(event.end_time).getTime() : startMs + 3_600_000;
      return { event, startMs, endMs: Number.isNaN(endMs) ? startMs + 3_600_000 : endMs };
    })
    .filter((item) => !Number.isNaN(item.startMs))
    .sort((a, b) => a.startMs - b.startMs);

  for (let i = 0; i < timedEvents.length - 1; i++) {
    const current = timedEvents[i];
    const next = timedEvents[i + 1];
    if (next.startMs < current.endMs) {
      insights.push({
        id: `overlap-${i}-${current.event.id ?? current.event.title}`,
        severity: "conflict",
        title: `${current.event.title || "Meeting"} overlaps ${next.event.title || "Next event"}`,
        subtitle: `${formatEventWindow(current.event)} vs ${formatEventWindow(next.event)}`,
        reason: "Two Google Calendar events overlap in the same time slot.",
        recommendation: "Reschedule one of the overlapping meetings in Google Calendar.",
        actionHref: "/dashboard/calendar",
        actionLabel: "Open Calendar",
        gapLabel: `Overlap ${formatDurationGap(current.endMs - next.startMs)}`,
      });
    }
  }

  // 2. Check each Calendar event against Flight departures & Saved Trips
  for (const { event, startMs, endMs } of timedEvents) {
    const eventTitle = event.title || "Calendar meeting";
    let matchedFlightInsight = false;

    for (const flight of parsedFlights) {
      const airportBufferStart = flight.departureMs - 2 * 3_600_000; // 2h before flight for airport check-in
      const flightWindowEnd = flight.departureMs + 3 * 3_600_000; // departure + flight transit window

      // Direct overlap with airport/flight window
      if (!flight.dateOnly && endMs > airportBufferStart && startMs < flightWindowEnd) {
        const directOverlap = startMs <= flight.departureMs && endMs >= flight.departureMs;
        insights.push({
          id: `flight-conflict-${flight.label}-${event.id ?? eventTitle}`,
          severity: "conflict",
          title: `${eventTitle} conflicts with ${flight.label}`,
          subtitle: `${formatEventWindow(event)} · Flight departs ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(flight.departureMs))}`,
          reason: directOverlap
            ? `This meeting occurs right at your ${flight.label} departure time to ${flight.destination}.`
            : `This meeting cuts into the 2-hour airport check-in & transit window before ${flight.label}.`,
          recommendation: "Move or cancel this meeting so you don't miss boarding.",
          actionHref: "/dashboard/calendar",
          actionLabel: "Review Calendar",
          gapLabel: directOverlap ? "Direct clash" : `${formatDurationGap(flight.departureMs - endMs)} before flight`,
        });
        matchedFlightInsight = true;
        break;
      }

      // Same-day or within 24h BEFORE flight departure -> Pack before this meeting!
      const msBeforeDeparture = flight.departureMs - endMs;
      if (msBeforeDeparture > 0 && msBeforeDeparture <= 24 * 3_600_000) {
        insights.push({
          id: `pack-early-${flight.label}-${event.id ?? eventTitle}`,
          severity: "pack_early",
          title: `Pack before "${eventTitle}"`,
          subtitle: `${formatEventWindow(event)} · ${flight.label} to ${flight.destination}`,
          reason: `This meeting ends ${formatDurationGap(msBeforeDeparture)} before your flight departure. Packing afterward leaves a tight turnaround before leaving for the airport.`,
          recommendation: "Complete your packing checklist before this meeting starts so your bag is ready to go.",
          actionHref: "/dashboard/packing",
          actionLabel: "Open Packing List",
          gapLabel: `${formatDurationGap(msBeforeDeparture)} before flight`,
        });
        matchedFlightInsight = true;
        break;
      }
    }

    // 3. Also check saved Trips if no Gmail flight matched
    if (!matchedFlightInsight) {
      for (const trip of trips) {
        if (!trip.departure_date) continue;
        const tripStart = new Date(`${trip.departure_date}T00:00:00`).getTime();
        const tripEnd = trip.return_date
          ? new Date(`${trip.return_date}T23:59:59`).getTime()
          : new Date(`${trip.departure_date}T23:59:59`).getTime();

        if (!Number.isNaN(tripStart) && startMs >= tripStart && startMs <= tripEnd) {
          insights.push({
            id: `trip-overlap-${trip.id ?? trip.trip_name}-${event.id ?? eventTitle}`,
            severity: "conflict",
            title: `${eventTitle} falls during "${trip.trip_name || trip.destination}"`,
            subtitle: `${formatEventWindow(event)} · Trip ${trip.origin || ""} → ${trip.destination || ""}`,
            reason: "This meeting is scheduled while you are planned to be traveling.",
            recommendation: "Confirm whether the meeting is remote/at your destination or needs rescheduling.",
            actionHref: "/dashboard/trips",
            actionLabel: "Check Trip",
            gapLabel: "During trip",
          });
          matchedFlightInsight = true;
          break;
        }

        const beforeTripMs = tripStart - endMs;
        if (!Number.isNaN(tripStart) && beforeTripMs > 0 && beforeTripMs <= 24 * 3_600_000) {
          insights.push({
            id: `trip-pack-${trip.id ?? trip.trip_name}-${event.id ?? eventTitle}`,
            severity: "pack_early",
            title: `Pack before "${eventTitle}"`,
            subtitle: `${formatEventWindow(event)} · Before ${trip.trip_name || trip.destination}`,
            reason: `Your trip starts within 24 hours after this meeting.`,
            recommendation: "Finish packing ahead of this meeting to avoid last-minute rushing.",
            actionHref: "/dashboard/packing",
            actionLabel: "Open Packing List",
            gapLabel: `${formatDurationGap(beforeTripMs)} to trip`,
          });
          matchedFlightInsight = true;
          break;
        }
      }
    }

    if (!matchedFlightInsight) {
      insights.push({
        id: `clear-${event.id ?? eventTitle}-${startMs}`,
        severity: "clear",
        title: eventTitle,
        subtitle: formatEventWindow(event),
        reason: "No overlap with detected flights or saved trip dates.",
        recommendation: "Schedule window looks clear.",
        gapLabel: "Clear",
      });
    }
  }

  // Sort: conflicts first, then pack_early reminders, then clear
  const rank: Record<ConflictSeverity, number> = { conflict: 0, pack_early: 1, clear: 2 };
  return insights.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export default function ScheduleConflictAnalyzer({
  insights,
  loading,
  calendarConnected,
}: {
  insights: ScheduleInsight[];
  loading: boolean;
  calendarConnected: boolean;
}) {
  const [filter, setFilter] = useState<"all" | ConflictSeverity>("all");
  const conflicts = insights.filter((item) => item.severity === "conflict");
  const packEarly = insights.filter((item) => item.severity === "pack_early");
  const clearItems = insights.filter((item) => item.severity === "clear");
  const visibleInsights =
    filter === "all" ? insights : insights.filter((item) => item.severity === filter);

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">CROSS-SCHEDULE CHECK</p>
          <h2 className="panel-title">Conflicts &amp; pre-flight packing alerts</h2>
          <p className="panel-subtitle">
            Compares your Google Calendar meetings against flight departures and trips.
          </p>
        </div>
        <span
          className={`status-pill ${
            conflicts.length > 0
              ? "status-danger"
              : packEarly.length > 0
                ? "status-warning"
                : "status-success"
          }`}
        >
          {loading
            ? "Analyzing"
            : conflicts.length > 0
              ? `${conflicts.length} conflict${conflicts.length > 1 ? "s" : ""}`
              : packEarly.length > 0
                ? `${packEarly.length} pack reminder`
                : "All clear"}
        </span>
      </div>

      <div className="conflict-summary-strip spacer-top">
        <button
          type="button"
          onClick={() => setFilter((cur) => (cur === "conflict" ? "all" : "conflict"))}
          className={`command-metric-card conflict-metric-btn is-danger ${filter === "conflict" ? "is-selected" : ""}`}
        >
          <span className="metric-label">Conflicts</span>
          <strong><AnimatedNumber value={conflicts.length} /></strong>
          <span>Overlap with flight/trip</span>
        </button>
        <button
          type="button"
          onClick={() => setFilter((cur) => (cur === "pack_early" ? "all" : "pack_early"))}
          className={`command-metric-card conflict-metric-btn is-warning ${filter === "pack_early" ? "is-selected" : ""}`}
        >
          <span className="metric-label">Pack early</span>
          <strong><AnimatedNumber value={packEarly.length} /></strong>
          <span>Meetings before departure</span>
        </button>
        <button
          type="button"
          onClick={() => setFilter((cur) => (cur === "clear" ? "all" : "clear"))}
          className={`command-metric-card conflict-metric-btn is-success ${filter === "clear" ? "is-selected" : ""}`}
        >
          <span className="metric-label">Clear events</span>
          <strong><AnimatedNumber value={clearItems.length} /></strong>
          <span>Safe time windows</span>
        </button>
      </div>

      {!loading && insights.length > 0 && (
        <div className="conflict-filter-bar spacer-top">
          <div className="trip-filter-pills" role="tablist" aria-label="Filter schedule alerts">
            {(
              [
                { id: "all", label: `All (${insights.length})`, tone: "cyan" },
                { id: "conflict", label: `Conflicts (${conflicts.length})`, tone: "rose" },
                { id: "pack_early", label: `Pack early (${packEarly.length})`, tone: "amber" },
                { id: "clear", label: `Clear (${clearItems.length})`, tone: "mint" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-tab-tone={tab.tone}
                className={`home-route-tab ${filter === tab.id ? "is-active" : ""}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && <p className="muted spacer-top">Scanning Calendar, Gmail flights, and Trips…</p>}

      {!loading && !calendarConnected && insights.length === 0 && (
        <div className="notice conflict-empty-notice spacer-top">
          <div className="list-row-main">
            <CalendarClock size={16} />
            <span>
              Connect Google Calendar to automatically detect meeting conflicts and pre-flight packing windows.
            </span>
          </div>
          <Link href="/dashboard/calendar" className="secondary-button button-small">
            Connect Calendar <ArrowRight size={12} />
          </Link>
        </div>
      )}

      {!loading && calendarConnected && insights.length === 0 && (
        <div className="empty-state">
          <p>No upcoming calendar events found in the next 90 days to conflict with travel.</p>
        </div>
      )}

      {!loading && insights.length > 0 && visibleInsights.length === 0 && (
        <div className="empty-state">
          <p>No items match the selected filter.</p>
        </div>
      )}

      {!loading && visibleInsights.length > 0 && (
        <div className="list-stack spacer-top">
          {visibleInsights.map((item) => {
            const Icon =
              item.severity === "conflict"
                ? AlertOctagon
                : item.severity === "pack_early"
                  ? Luggage
                  : CheckCircle2;
            const pillClass =
              item.severity === "conflict"
                ? "status-danger"
                : item.severity === "pack_early"
                  ? "status-warning"
                  : "status-success";

            return (
              <article
                key={item.id}
                className={`conflict-insight-card severity-${item.severity}`}
              >
                <div className="conflict-insight-head">
                  <div className="list-row-main">
                    <span className={`conflict-icon severity-${item.severity}`}>
                      <Icon size={16} />
                    </span>
                    <div>
                      <p className="list-row-title">{item.title}</p>
                      <p className="list-row-detail">{item.subtitle}</p>
                    </div>
                  </div>
                  <span className={`status-pill ${pillClass}`}>{item.gapLabel}</span>
                </div>

                <p className="conflict-insight-reason">{item.reason}</p>

                <div className="conflict-insight-foot">
                  <span className="conflict-insight-rec">
                    {item.severity === "conflict" && <ShieldAlert size={13} />}
                    {item.severity === "pack_early" && <Clock3 size={13} />}
                    {item.severity === "clear" && <Plane size={13} />}
                    {item.recommendation}
                  </span>
                  {item.actionHref && item.actionLabel && (
                    <Link href={item.actionHref} className="secondary-button button-small">
                      {item.actionLabel} <ArrowRight size={12} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
