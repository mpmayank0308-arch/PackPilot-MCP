"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Hotel, Luggage, Plane, RefreshCw, ShieldAlert } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import ScheduleConflictAnalyzer, {
  analyzeScheduleConflicts,
} from "../../../components/dashboard/ScheduleConflictAnalyzer";
import WeatherCard from "../../../components/dashboard/WeatherCard";
import type { GmailBookings } from "../../../components/dashboard/McpCommandCenter";
import { apiGet, apiPost } from "../../../lib/api";
import { formatDate, getErrorMessage } from "../../../lib/utils";
import type { CalendarEvent, DashboardSummary, Trip } from "../../../types";

export default function PrepAndConflictsPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [bookings, setBookings] = useState<GmailBookings>({ flights: [], hotels: [] });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    const [summaryRes, gmailStatusRes, calStatusRes, calEventsRes, tripsRes, approvalsRes] =
      await Promise.allSettled([
        apiGet<DashboardSummary>("/dashboard/summary"),
        apiGet<{ status?: string }>("/gmail/status"),
        apiGet<{ status?: string }>("/calendar/status"),
        apiGet<{ events?: CalendarEvent[] }>("/calendar/events"),
        apiPost<{ trips?: Trip[] }>("/trips/my", {}),
        apiGet<{ approvals?: unknown[] }>("/approvals/"),
      ]);

    if (summaryRes.status === "fulfilled") setSummary(summaryRes.value);
    if (gmailStatusRes.status === "fulfilled" && gmailStatusRes.value.status === "connected") {
      try {
        const gmailBookings = await apiGet<GmailBookings>("/gmail/bookings");
        setBookings({
          flights: gmailBookings.flights || [],
          hotels: gmailBookings.hotels || [],
        });
      } catch {
        setBookings({ flights: [], hotels: [] });
      }
    } else {
      setBookings({ flights: [], hotels: [] });
    }
    if (calStatusRes.status === "fulfilled") {
      setCalendarConnected(calStatusRes.value.status === "connected");
    }
    if (calEventsRes.status === "fulfilled") {
      setEvents(Array.isArray(calEventsRes.value.events) ? calEventsRes.value.events : []);
    }
    if (tripsRes.status === "fulfilled") {
      setTrips(Array.isArray(tripsRes.value.trips) ? tripsRes.value.trips : []);
    }
    if (approvalsRes.status === "fulfilled") {
      setPendingApprovals(Array.isArray(approvalsRes.value.approvals) ? approvalsRes.value.approvals.length : 0);
    }

    if (summaryRes.status === "rejected" && calStatusRes.status === "rejected") {
      setError(getErrorMessage(summaryRes.reason, "Could not load travel preparation data."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const insights = useMemo(
    () => analyzeScheduleConflicts({ events, bookings, trips }),
    [events, bookings, trips],
  );

  const primaryFlight = bookings.flights[0];
  const primaryHotel = bookings.hotels[0];
  const destination = primaryFlight?.destination || primaryHotel?.destination || summary?.trip?.destination || undefined;
  const targetDate = primaryFlight?.departure_date || primaryHotel?.check_in || null;

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="SCHEDULE & PACKING CHECK"
          title="Prep & conflicts"
          description="Spots meeting conflicts against flights/trips and warns you to pack before pre-departure meetings."
          action={
            <button
              type="button"
              className="secondary-button button-small"
              onClick={() => void loadAll()}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? "spin" : ""} /> Re-scan schedules
            </button>
          }
        />

        {error && <div className="notice notice-error spacer-top">{error}</div>}

        <ScheduleConflictAnalyzer
          insights={insights}
          loading={loading}
          calendarConnected={calendarConnected}
        />

        <div className="grid-2 spacer-top-lg">
          <WeatherCard destination={destination} targetDate={targetDate} />

          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">TRAVEL ESSENTIALS</p>
                <h2 className="panel-title">Trip preparation items</h2>
                <p className="panel-subtitle">Direct status of bookings, packing, and pending calendar approvals.</p>
              </div>
              <Luggage size={18} color="var(--accent-light)" />
            </div>

            <div className="list-stack spacer-top">
              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><Plane size={15} /></span>
                  <div>
                    <p className="list-row-title">Flight booking</p>
                    <p className="list-row-detail">
                      {primaryFlight
                        ? `${primaryFlight.airline} ${primaryFlight.flight_number} · ${primaryFlight.origin || ""} → ${primaryFlight.destination || ""}`
                        : "No flight detected from Gmail"}
                    </p>
                  </div>
                </div>
                <span className={`status-pill ${primaryFlight ? "status-success" : "status-neutral"}`}>
                  {primaryFlight ? "Confirmed" : "Missing"}
                </span>
              </div>

              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><Hotel size={15} /></span>
                  <div>
                    <p className="list-row-title">Hotel stay</p>
                    <p className="list-row-detail">
                      {primaryHotel
                        ? `${primaryHotel.hotel_name} · ${primaryHotel.check_in ? formatDate(primaryHotel.check_in) : ""}`
                        : "No hotel detected from Gmail"}
                    </p>
                  </div>
                </div>
                <span className={`status-pill ${primaryHotel ? "status-success" : "status-neutral"}`}>
                  {primaryHotel ? "Confirmed" : "Missing"}
                </span>
              </div>

              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><CalendarDays size={15} /></span>
                  <div>
                    <p className="list-row-title">Pending calendar approvals</p>
                    <p className="list-row-detail">
                      {pendingApprovals > 0
                        ? `${pendingApprovals} requested event waiting for your approval`
                        : "No unapproved calendar requests"}
                    </p>
                  </div>
                </div>
                <Link href="/dashboard/calendar" className="secondary-button button-small">
                  {pendingApprovals > 0 ? (
                    <>
                      <ShieldAlert size={12} /> Approve ({pendingApprovals})
                    </>
                  ) : (
                    <>Calendar <ArrowRight size={12} /></>
                  )}
                </Link>
              </div>

              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><Luggage size={15} /></span>
                  <div>
                    <p className="list-row-title">Packing checklist</p>
                    <p className="list-row-detail">
                      {summary?.checklist?.packing_list
                        ? "Packing list generated for your destination"
                        : "Generate a weather-adaptive list before your pre-flight meetings"}
                    </p>
                  </div>
                </div>
                <Link href="/dashboard/packing" className="primary-button button-small">
                  Open list <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
