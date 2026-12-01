"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Clock3,
  Hotel,
  Mail,
  MapPin,
  Plane,
  RefreshCw,
  Ticket,
} from "lucide-react";
import DashboardLayout from "../layout/DashboardLayout";
import PageHeader from "./PageHeader";
import CalendarContext from "./CalendarContext";
import WeatherCard from "./WeatherCard";
import AnimatedNumber from "../ui/AnimatedNumber";
import ElevenLabsSummaryCard, { type VoiceSummaryPayload } from "../voice/ElevenLabsSummaryCard";
import { analyzeScheduleConflicts } from "./ScheduleConflictAnalyzer";
import { apiGet, apiPost, apiUrl } from "../../lib/api";
import { formatDate, getErrorMessage } from "../../lib/utils";
import type { CalendarEvent, Trip } from "../../types";

export interface GmailFlight {
  airline: string;
  flight_number: string;
  departure_time: string | null;
  departure_date?: string | null;
  local_departure_time?: string | null;
  current_status: string | null;
  delay_minutes?: number | null;
  origin?: string | null;
  destination?: string | null;
  arrival_date?: string | null;
  arrival_time?: string | null;
  booking_reference?: string | null;
}

export interface GmailHotel {
  source_email_id: string;
  hotel_name: string;
  destination?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  booking_status?: string | null;
  booking_reference?: string | null;
}

export interface GmailBookings {
  flights: GmailFlight[];
  hotels: GmailHotel[];
}

const textOrFallback = (data: unknown, fallback = "Not Available") =>
  data === null || data === undefined || data === "" ? fallback : String(data);

function formatDeparture(flight: GmailFlight): string {
  if (flight.departure_time) {
    const parsed = new Date(flight.departure_time);
    if (!Number.isNaN(parsed.getTime())) {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(parsed);
    }
  }
  const parts = [flight.departure_date, flight.local_departure_time].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Not Available";
}

function nightsBetween(checkIn?: string | null, checkOut?: string | null): number | null {
  if (!checkIn || !checkOut) return null;
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  return diff > 0 ? diff : null;
}

export default function McpCommandCenter() {
  const [bookings, setBookings] = useState<GmailBookings>({ flights: [], hotels: [] });
  const [gmailStatus, setGmailStatus] = useState("not_connected");
  const [calendarStatus, setCalendarStatus] = useState("not_connected");
  const [configured, setConfigured] = useState(false);
  const [calendarConfigured, setCalendarConfigured] = useState(false);
  const [oauthNotice, setOauthNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [gmailRes, calendarRes] = await Promise.allSettled([
        apiGet<{ status: string; configured: boolean }>("/gmail/status"),
        apiGet<{ status: string; configured: boolean }>("/calendar/status"),
      ]);

      if (calendarRes.status === "fulfilled") {
        setCalendarStatus(calendarRes.value.status);
        setCalendarConfigured(calendarRes.value.configured);
      }

      if (gmailRes.status === "fulfilled") {
        setGmailStatus(gmailRes.value.status);
        setConfigured(gmailRes.value.configured);
        if (gmailRes.value.status === "connected") {
          const result = await apiGet<GmailBookings>("/gmail/bookings");
          setBookings({ flights: result.flights || [], hotels: result.hotels || [] });
        } else {
          setBookings({ flights: [], hotels: [] });
        }
      } else {
        throw gmailRes.reason;
      }
    } catch (reason) {
      setError(getErrorMessage(reason, "Gmail bookings could not be loaded."));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const result = new URLSearchParams(window.location.search).get("gmail");
    if (result === "connected") {
      setOauthNotice("Gmail connected. Scanning your bookings now.");
    } else if (result === "denied") {
      setOauthNotice("Gmail access was not granted.");
    } else if (result === "error") {
      setOauthNotice("Gmail authorization failed. Check your Google OAuth configuration and try again.");
    }
    if (result) window.history.replaceState(null, "", window.location.pathname);
  }, [refresh]);

  useEffect(() => {
    if (gmailStatus !== "connected") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(true);
    }, 60_000);
    const onFocus = () => {
      void refresh(true);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [gmailStatus, refresh]);

  const nextFlight =
    [...bookings.flights]
      .filter((flight) => flight.departure_time && !Number.isNaN(new Date(flight.departure_time).getTime()))
      .sort((a, b) => new Date(a.departure_time!).getTime() - new Date(b.departure_time!).getTime())
      .find((flight) => new Date(flight.departure_time!).getTime() >= Date.now()) ||
    bookings.flights[0];

  const primaryHotel = bookings.hotels[0];
  const destination = nextFlight?.destination || primaryHotel?.destination || "";
  const travelDate = nextFlight?.departure_date || primaryHotel?.check_in || null;

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="OVERVIEW"
          title="Trip command deck"
          description="Visual itineraries extracted from Gmail, synced with 90-day Calendar events and live weather."
          action={
            <div className="header-actions">
              {gmailStatus !== "connected" && (
                configured ? (
                  <a className="primary-button button-small" href={apiUrl("/gmail/connect")}>
                    <Mail size={14} /> Connect Gmail
                  </a>
                ) : (
                  <button
                    type="button"
                    className="primary-button button-small"
                    onClick={() =>
                      setOauthNotice("Google OAuth is not configured in backend/.env (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_ENCRYPTION_KEY).")
                    }
                  >
                    <Mail size={14} /> Connect Gmail
                  </button>
                )
              )}
              {calendarStatus !== "connected" && (
                calendarConfigured ? (
                  <a className="secondary-button button-small" href={apiUrl("/calendar/connect")}>
                    <CalendarDays size={14} /> Connect Calendar
                  </a>
                ) : (
                  <button
                    type="button"
                    className="secondary-button button-small"
                    onClick={() =>
                      setOauthNotice("Google OAuth is not configured in backend/.env (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_ENCRYPTION_KEY).")
                    }
                  >
                    <CalendarDays size={14} /> Connect Calendar
                  </button>
                )
              )}
              <button
                type="button"
                className="secondary-button button-small"
                onClick={() => void refresh()}
                disabled={loading}
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} /> Refresh
              </button>
            </div>
          }
        />

        {oauthNotice && <div className="notice spacer-top">{oauthNotice}</div>}

        {/* Hero Summary */}
        <section className="panel trip-overview-card">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">NEXT UPCOMING JOURNEY</p>
              <h2 className="trip-destination">
                {destination || "Connect Gmail to auto-detect your trip"}
              </h2>
              <p className="panel-subtitle">
                {nextFlight
                  ? `${textOrFallback(nextFlight.airline)} · Flight ${textOrFallback(nextFlight.flight_number)}`
                  : primaryHotel
                    ? `${primaryHotel.hotel_name} · ${textOrFallback(primaryHotel.check_in)}`
                    : "Your flight boarding passes and hotel stays appear here automatically."}
              </p>
            </div>
            <span className={`status-pill ${gmailStatus === "connected" ? "status-success" : "status-neutral"}`}>
              <span className={`integration-status-dot ${gmailStatus === "connected" ? "status-connected" : "status-unknown"}`} />
              Gmail {gmailStatus === "connected" ? "Synced" : "Not Connected"}
            </span>
          </div>

          {nextFlight && (
            <div className="trip-route-banner">
              <span className="route-endpoint">{textOrFallback(nextFlight.origin)}</span>
              <span className="route-line route-line-animated" aria-hidden="true">
                <Plane size={18} className="route-plane-glide" />
              </span>
              <span className="route-endpoint">{textOrFallback(nextFlight.destination)}</span>
            </div>
          )}

          <div className="command-metrics">
            <div className="command-metric-card">
              <span className="metric-label">Flights</span>
              <strong><AnimatedNumber value={bookings.flights.length} /></strong>
              <span>Active passes</span>
            </div>
            <div className="command-metric-card">
              <span className="metric-label">Hotels</span>
              <strong><AnimatedNumber value={bookings.hotels.length} /></strong>
              <span>Confirmed stays</span>
            </div>
            <div className="command-metric-card">
              <span className="metric-label">Departure</span>
              <strong>{travelDate ? formatDate(travelDate) : "—"}</strong>
              <span>{nextFlight?.booking_reference ? `PNR ${nextFlight.booking_reference}` : "Primary travel date"}</span>
            </div>
            <div className="command-metric-card">
              <span className="metric-label">Status</span>
              <strong>{textOrFallback(nextFlight?.current_status, "Standby")}</strong>
              <span>{nextFlight?.local_departure_time || "Live schedule"}</span>
            </div>
          </div>
        </section>

        {/* Visual Boarding Passes & Hotel Stays */}
        <section className="spacer-top-lg">
          <div className="section-heading">
            <div>
              <p className="eyebrow">GMAIL EXTRACTOR</p>
              <h2>Boarding passes &amp; stays</h2>
            </div>
            <Link href="/dashboard/packing" className="secondary-button button-small">
              Pack for this trip <ArrowRight size={13} />
            </Link>
          </div>

          {!configured && <div className="notice">Configure Google OAuth to connect Gmail.</div>}
          {gmailStatus !== "connected" && configured && (
            <div className="notice">Connect Gmail above to scan flight &amp; hotel confirmations (read-only).</div>
          )}
          {loading && <p className="muted">Syncing bookings from Gmail…</p>}
          {error && <div className="notice notice-error">{error}</div>}
          {!loading && !error && gmailStatus === "connected" && !bookings.flights.length && !bookings.hotels.length && (
            <div className="panel empty-state">
              <p>No flight or hotel confirmation emails were found in Gmail yet.</p>
            </div>
          )}

          <div className="grid-2">
            {/* Flight Boarding-Pass Cards */}
            {bookings.flights.map((flight, index) => (
              <article className="panel boarding-pass-card" key={`${flight.flight_number}-${index}`}>
                <div className="pass-header">
                  <div className="pass-identity">
                    <span className="stat-icon"><Plane size={16} /></span>
                    <div>
                      <strong>{textOrFallback(flight.airline)}</strong>
                      <span>Flight {textOrFallback(flight.flight_number)}</span>
                    </div>
                  </div>
                  <span className="status-pill status-success">
                    <span className="live-pulse-dot" />
                    {textOrFallback(flight.current_status, "scheduled")}
                  </span>
                </div>

                <div className="pass-route-visual">
                  <div className="pass-city">
                    <small>ORIGIN</small>
                    <strong>{textOrFallback(flight.origin)}</strong>
                  </div>
                  <div className="pass-flight-track" aria-hidden="true">
                    <span className="pass-track-dot" />
                    <span className="pass-track-line" />
                    <Plane size={15} className="pass-track-plane" />
                    <span className="pass-track-dot" />
                  </div>
                  <div className="pass-city is-right">
                    <small>DESTINATION</small>
                    <strong>{textOrFallback(flight.destination)}</strong>
                  </div>
                </div>

                <div className="pass-footer-strip">
                  <div className="pass-chip">
                    <Clock3 size={12} />
                    <div>
                      <small>DEPARTURE</small>
                      <strong>{formatDeparture(flight)}</strong>
                    </div>
                  </div>
                  <div className="pass-chip">
                    <CalendarDays size={12} />
                    <div>
                      <small>ARRIVAL</small>
                      <strong>
                        {flight.arrival_date || flight.arrival_time
                          ? [flight.arrival_date, flight.arrival_time].filter(Boolean).join(" ")
                          : "TBD"}
                      </strong>
                    </div>
                  </div>
                  <div className="pass-chip">
                    <Ticket size={12} />
                    <div>
                      <small>REFERENCE</small>
                      <strong>{textOrFallback(flight.booking_reference)}</strong>
                    </div>
                  </div>
                </div>
                <div className="pass-action-strip">
                  <Link
                    href={`/dashboard/refunds?${new URLSearchParams({
                      airline: flight.airline || "",
                      flight: flight.flight_number || "",
                    })}`}
                    className="secondary-button button-small"
                  >
                    {["cancelled", "canceled", "delayed"].includes(
                      (flight.current_status || "").toLowerCase(),
                    )
                      ? "Claim refund / guide"
                      : "Refund & delay guide"}{" "}
                    <ArrowRight size={12} />
                  </Link>
                </div>
              </article>
            ))}

            {/* Hotel Stay Pass Cards */}
            {bookings.hotels.map((hotel, index) => {
              const nights = nightsBetween(hotel.check_in, hotel.check_out);
              return (
                <article className="panel hotel-pass-card" key={`${hotel.source_email_id}-${index}`}>
                  <div className="pass-header">
                    <div className="pass-identity">
                      <span className="stat-icon"><Hotel size={16} /></span>
                      <div>
                        <strong>{hotel.hotel_name}</strong>
                        <span>
                          <MapPin size={11} /> {textOrFallback(hotel.destination)}
                        </span>
                      </div>
                    </div>
                    <span className="status-pill status-neutral">
                      {textOrFallback(hotel.booking_status, "Confirmed")}
                    </span>
                  </div>

                  <div className="pass-route-visual">
                    <div className="pass-city">
                      <small>CHECK-IN</small>
                      <strong>{hotel.check_in ? formatDate(hotel.check_in) : "Not Available"}</strong>
                    </div>
                    <div className="hotel-nights-badge">
                      {nights ? (
                        <>
                          <AnimatedNumber value={nights} /> {nights === 1 ? "night" : "nights"}
                        </>
                      ) : (
                        "Stay"
                      )}
                    </div>
                    <div className="pass-city is-right">
                      <small>CHECK-OUT</small>
                      <strong>{hotel.check_out ? formatDate(hotel.check_out) : "Not Available"}</strong>
                    </div>
                  </div>

                  <div className="pass-footer-strip">
                    <div className="pass-chip">
                      <MapPin size={12} />
                      <div>
                        <small>CITY</small>
                        <strong>{textOrFallback(hotel.destination)}</strong>
                      </div>
                    </div>
                    <div className="pass-chip">
                      <Ticket size={12} />
                      <div>
                        <small>CONFIRMATION</small>
                        <strong>{textOrFallback(hotel.booking_reference)}</strong>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Balanced Weather + Calendar Row */}
        <div className="grid-2 spacer-top-lg">
          <WeatherCard destination={destination} targetDate={travelDate} />
          <CalendarContext compact bookings={bookings} />
        </div>

        {/* ElevenLabs Overview Briefing (Flights + Meetings + Collisions) */}
        <div className="spacer-top-lg">
          <ElevenLabsSummaryCard
            eyebrow="ELEVENLABS · OVERVIEW BRIEFING"
            title="Voice summary of flights, meetings & collisions"
            subtitle="Summarizes Gmail flights, 90-day Google Calendar meetings, and detected schedule collisions into spoken audio."
            buttonLabel="Summarize & speak overview"
            onGenerate={async () => {
              const [eventsRes, tripsRes] = await Promise.allSettled([
                apiGet<{ events?: CalendarEvent[] }>("/calendar/events"),
                apiPost<{ trips?: Trip[] }>("/trips/my", {}),
              ]);
              const events =
                eventsRes.status === "fulfilled" && Array.isArray(eventsRes.value.events)
                  ? eventsRes.value.events
                  : [];
              const trips =
                tripsRes.status === "fulfilled" && Array.isArray(tripsRes.value.trips)
                  ? tripsRes.value.trips
                  : [];
              const insights = analyzeScheduleConflicts({ events, bookings, trips });
              const conflicts = insights.filter((i) => i.severity === "conflict");
              const packReminders = insights
                .filter((i) => i.severity === "pack_early")
                .map((i) => `${i.title} (${i.gapLabel})`);
              return apiPost<VoiceSummaryPayload>("/voice/overview", {
                flights: bookings.flights,
                hotels: bookings.hotels,
                events,
                conflicts,
                pack_reminders: packReminders,
              });
            }}
          />
        </div>
      </div>
    </DashboardLayout>
  );
}
