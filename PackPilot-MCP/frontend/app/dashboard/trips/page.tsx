"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, MapPin, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import TripSelector from "../../../components/dashboard/TripSelector";
import { apiPost } from "../../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../../lib/utils";
import type { Trip } from "../../../types";

interface TripsResponse {
  message?: string;
  trips?: Trip[] | null;
}

interface CreateTripResponse {
  message?: string;
  trip?: unknown;
}

export default function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tripName, setTripName] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [purpose, setPurpose] = useState("");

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
      setMessage(result.message || "Trip was created by the API.");
      setTripName("");
      setOrigin("");
      setDestination("");
      setReturnDate("");
      setPurpose("");
      await loadTrips();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Trip could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="TRIP MANAGEMENT"
          title="Your trips"
          description="Review the trips returned by your account and add a new itinerary."
          action={<button className="secondary-button" onClick={() => void loadTrips()} disabled={loading}><RefreshCw size={14} /> Refresh trips</button>}
        />
        {error && <div className="notice notice-error spacer-top"><ShieldAlert size={16} />{error}</div>}
        {message && <div className="notice notice-success spacer-top">{message}</div>}

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">ITINERARIES</p>
              <h2 className="panel-title">Saved trips</h2>
              <p className="panel-subtitle">Choose an active trip for this page session only.</p>
            </div>
            {trips.length > 0 ? <TripSelector trips={trips} selectedTripId={selectedTripId} onSelect={setSelectedTripId} /> : <span className="status-pill status-neutral">{loading ? "Refreshing" : `${trips.length} returned`}</span>}
          </div>
          {loading && <p className="muted spacer-top">Loading trips…</p>}
          {!loading && trips.length === 0 && !error && (
            <div className="empty-state"><div><div className="empty-state-icon"><MapPin size={18} /></div><p>No trips were returned for this account yet.</p></div></div>
          )}
          {!loading && trips.length > 0 && (
            <div className="grid-2 spacer-top">
              {trips.map((trip, index) => (
                <article className="list-row" key={trip.id ?? `${trip.trip_name ?? trip.name}-${index}`}>
                  <div className="list-row-main">
                    <span className="stat-icon"><MapPin size={16} /></span>
                    <div>
                      <p className="list-row-title">{trip.trip_name || trip.name || "Untitled trip"}</p>
                      <p className="list-row-detail">{trip.origin || "Origin not provided"} → {trip.destination || "Destination not provided"}</p>
                      <p className="list-row-detail">{formatDate(trip.departure_date)}{trip.return_date ? ` – ${formatDate(trip.return_date)}` : ""}</p>
                    </div>
                  </div>
                  <div className="trip-card-actions">
                    {String(trip.id ?? index) === selectedTripId && <span className="status-pill status-success">Selected</span>}
                    <span className={`status-pill ${trip.trip_status === "active" || trip.status === "active" ? "status-success" : "status-neutral"}`}>
                      {titleCase(trip.trip_status || trip.status || "planned")}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">NEW ITINERARY</p>
              <h2 className="panel-title">Create a trip</h2>
              <p className="panel-subtitle">Submits to the existing trips API. The server validates and stores the trip.</p>
            </div>
            <span className="stat-icon"><Plus size={16} /></span>
          </div>
          <form className="form-grid spacer-top" onSubmit={handleCreate}>
            <div className="field"><label htmlFor="trip-name">Trip name</label><input id="trip-name" value={tripName} onChange={(event) => setTripName(event.target.value)} required /></div>
            <div className="field"><label htmlFor="purpose">Purpose (optional)</label><input id="purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Business, leisure…" /></div>
            <div className="field"><label htmlFor="origin">Origin</label><input id="origin" value={origin} onChange={(event) => setOrigin(event.target.value)} required /></div>
            <div className="field"><label htmlFor="destination">Destination</label><input id="destination" value={destination} onChange={(event) => setDestination(event.target.value)} required /></div>
            <div className="field"><label htmlFor="departure">Departure date</label><input id="departure" type="date" value={departureDate} onChange={(event) => setDepartureDate(event.target.value)} required /></div>
            <div className="field"><label htmlFor="return">Return date (optional)</label><input id="return" type="date" min={departureDate} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} /></div>
            <div className="form-actions field-wide">
              <span className="muted"><ArrowDownToLine size={13} /> Saved trips require a signed-in session.</span>
              <button type="submit" className="primary-button" disabled={submitting}>{submitting ? "Creating…" : "Create trip"}</button>
            </div>
          </form>
        </section>
      </div>
    </DashboardLayout>
  );
}