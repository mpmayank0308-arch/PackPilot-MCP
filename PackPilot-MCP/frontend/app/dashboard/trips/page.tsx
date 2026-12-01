"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  Luggage,
  MapPin,
  Plane,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AnimatedNumber from "../../../components/ui/AnimatedNumber";
import { apiPost } from "../../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../../lib/utils";
import type { Trip } from "../../../types";

interface TripsResponse {
  message?: string;
  trips?: Trip[] | null;
}

interface CreateTripResponse {
  message?: string;
  trip?: Trip;
}

type StatusFilter = "all" | "planned" | "active" | "completed";

function tripDurationDays(start?: string, end?: string | null): number {
  if (!start || !end) return 1;
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1);
}

function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export default function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [tripName, setTripName] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [purpose, setPurpose] = useState("leisure");

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiPost<TripsResponse>("/trips/my", {});
      const receivedTrips = response.trips;
      if (!Array.isArray(receivedTrips)) {
        setTrips([]);
        setError("The trips API response did not include a trips list.");
        return;
      }
      setTrips(receivedTrips);
      setSelectedTripId((current) => {
        if (current && receivedTrips.some((trip, index) => String(trip.id ?? index) === current)) {
          return current;
        }
        return receivedTrips.length ? String(receivedTrips[0].id ?? 0) : "";
      });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Trips could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setDepartureDate((current) => current || new Date().toISOString().slice(0, 10));
    void loadTrips();
  }, [loadTrips]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const result = await apiPost<CreateTripResponse>("/trips/", {
        trip_name: tripName,
        origin,
        destination,
        departure_date: departureDate,
        return_date: returnDate || null,
        purpose: purpose || null,
      });
      setMessage(result.message || "Trip created.");
      setTripName("");
      setOrigin("");
      setDestination("");
      setReturnDate("");
      setPurpose("leisure");
      await loadTrips();
      if (result.trip?.id !== undefined) {
        setSelectedTripId(String(result.trip.id));
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Trip could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  const visibleTrips = useMemo(() => {
    if (filter === "all") return trips;
    return trips.filter(
      (trip) => (trip.trip_status || trip.status || "planned").toLowerCase() === filter,
    );
  }, [trips, filter]);

  const selectedTrip =
    trips.find((trip, idx) => String(trip.id ?? idx) === selectedTripId) || visibleTrips[0] || null;

  const upcomingCount = useMemo(
    () => trips.filter((t) => (daysUntil(t.departure_date) ?? -1) >= 0).length,
    [trips],
  );
  const totalDays = useMemo(
    () => trips.reduce((acc, t) => acc + tripDurationDays(t.departure_date, t.return_date), 0),
    [trips],
  );
  const selectedCountdown = selectedTrip ? daysUntil(selectedTrip.departure_date) : null;
  const draftDuration = tripDurationDays(departureDate, returnDate || departureDate);

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="MY TRIPS"
          title="Trip planner & routes"
          description="Click any saved itinerary to inspect its route countdown, duration, and launch packing or audits."
          action={
            <button type="button" className="secondary-button button-small" onClick={() => void loadTrips()} disabled={loading}>
              <RefreshCw size={13} className={loading ? "spin" : ""} /> Refresh
            </button>
          }
        />

        {error && <div className="notice notice-error spacer-top"><ShieldAlert size={16} />{error}</div>}
        {message && <div className="notice notice-success spacer-top">{message}</div>}

        {/* Animated KPI Strip */}
        <section className="grid-3">
          <div className="stat-card">
            <div className="stat-label-row"><Compass size={15} /> Total trips</div>
            <p className="stat-value"><AnimatedNumber value={trips.length} /></p>
            <p className="stat-note">Saved to your private account</p>
          </div>
          <div className="stat-card">
            <div className="stat-label-row"><CalendarDays size={15} /> Upcoming departures</div>
            <p className="stat-value"><AnimatedNumber value={upcomingCount} /></p>
            <p className="stat-note">Departing today or later</p>
          </div>
          <div className="stat-card">
            <div className="stat-label-row"><Plane size={15} /> Planned travel days</div>
            <p className="stat-value"><AnimatedNumber value={totalDays} /></p>
            <p className="stat-note">Across all saved itineraries</p>
          </div>
        </section>

        {/* Selected Trip Interactive Spotlight */}
        {selectedTrip && (
          <section className="panel trip-overview-card spacer-top-lg">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">SELECTED ITINERARY</p>
                <h2 className="trip-destination">{selectedTrip.trip_name || selectedTrip.name || "Untitled trip"}</h2>
                <p className="panel-subtitle">
                  {formatDate(selectedTrip.departure_date)}
                  {selectedTrip.return_date ? ` – ${formatDate(selectedTrip.return_date)}` : ""}
                  {selectedTrip.purpose ? ` · ${titleCase(selectedTrip.purpose)}` : ""}
                </p>
              </div>
              <span className="status-pill status-success">
                {selectedCountdown === null
                  ? titleCase(selectedTrip.trip_status || selectedTrip.status || "planned")
                  : selectedCountdown === 0
                    ? "Departs today"
                    : selectedCountdown > 0
                      ? `In ${selectedCountdown}d`
                      : `${Math.abs(selectedCountdown)}d ago`}
              </span>
            </div>

            <div className="trip-route-banner">
              <span className="route-endpoint">{selectedTrip.origin || "Origin"}</span>
              <span className="route-line route-line-animated" aria-hidden="true">
                <Plane size={18} className="route-plane-glide" />
              </span>
              <span className="route-endpoint">{selectedTrip.destination || "Destination"}</span>
            </div>

            <div className="trip-spotlight-footer">
              <span className="status-pill status-neutral">
                <AnimatedNumber value={tripDurationDays(selectedTrip.departure_date, selectedTrip.return_date)} /> day itinerary
              </span>
              <div className="header-actions">
                <Link href="/dashboard/packing" className="secondary-button button-small">
                  <Luggage size={13} /> Packing list <ArrowRight size={12} />
                </Link>
                <Link href="/dashboard/audits" className="secondary-button button-small">
                  <ShieldCheck size={13} /> Collision check <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Split: Interactive Trips List + New Trip Composer */}
        <div className="grid-2 spacer-top-lg">
          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">ITINERARY VAULT</p>
                <h2 className="panel-title">Your trips</h2>
              </div>
              <div className="trip-filter-pills" role="tablist" aria-label="Filter trips">
                {(["all", "planned", "active", "completed"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    data-tab-tone={tab === "all" ? "cyan" : tab === "planned" ? "sky" : tab === "active" ? "mint" : "sand"}
                    className={`home-route-tab ${filter === tab ? "is-active" : ""}`}
                    onClick={() => setFilter(tab)}
                  >
                    {titleCase(tab)}
                  </button>
                ))}
              </div>
            </div>

            {loading && <p className="muted spacer-top">Loading trips…</p>}
            {!loading && visibleTrips.length === 0 && (
              <div className="empty-state">
                <div>
                  <div className="empty-state-icon"><MapPin size={18} /></div>
                  <p>{trips.length === 0 ? "Create your first trip on the right to see route tracking." : `No ${filter} trips.`}</p>
                </div>
              </div>
            )}

            {!loading && visibleTrips.length > 0 && (
              <div className="list-stack spacer-top">
                {visibleTrips.map((trip, index) => {
                  const id = String(trip.id ?? index);
                  const isSelected = selectedTrip && String(selectedTrip.id ?? "") === String(trip.id ?? "");
                  const days = tripDurationDays(trip.departure_date, trip.return_date);
                  return (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setSelectedTripId(id)}
                      className={`trip-select-card ${isSelected ? "is-selected" : ""}`}
                    >
                      <div className="list-row-main">
                        <span className="stat-icon"><MapPin size={15} /></span>
                        <div className="trip-card-copy">
                          <p className="list-row-title">{trip.trip_name || trip.name || "Untitled trip"}</p>
                          <p className="list-row-detail">
                            {trip.origin || "Origin"} → {trip.destination || "Destination"} · {formatDate(trip.departure_date)}
                          </p>
                        </div>
                      </div>
                      <div className="trip-card-actions">
                        <span className={`status-pill ${isSelected ? "status-success" : "status-neutral"}`}>
                          {days}d
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">NEW ITINERARY</p>
                <h2 className="panel-title">Plan a trip</h2>
                <p className="panel-subtitle">Live preview: <AnimatedNumber value={draftDuration} /> {draftDuration === 1 ? "day" : "days"}</p>
              </div>
              <span className="stat-icon"><Plus size={16} /></span>
            </div>

            <form className="form-grid spacer-top" onSubmit={handleCreate}>
              <div className="field">
                <label htmlFor="trip-name">Trip name</label>
                <input id="trip-name" value={tripName} onChange={(e) => setTripName(e.target.value)} placeholder="Goa Weekend" required />
              </div>
              <div className="field">
                <label htmlFor="purpose">Purpose</label>
                <select id="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                  <option value="leisure">Leisure</option>
                  <option value="business">Business</option>
                  <option value="family">Family</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="origin">Origin</label>
                <input id="origin" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Delhi" required />
              </div>
              <div className="field">
                <label htmlFor="destination">Destination</label>
                <input id="destination" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Singapore" required />
              </div>
              <div className="field">
                <label htmlFor="departure">Departure date</label>
                <input id="departure" type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="return">Return date (optional)</label>
                <input id="return" type="date" min={departureDate} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
              </div>
              <div className="form-actions field-wide">
                <span className="muted">Stored privately for your account</span>
                <button type="submit" className="primary-button" disabled={submitting}>
                  {submitting ? "Creating…" : <><Plus size={14} /> Create trip</>}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
