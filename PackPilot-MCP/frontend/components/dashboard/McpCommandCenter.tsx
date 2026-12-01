"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plane, Hotel, RefreshCw } from "lucide-react";
import DashboardLayout from "../layout/DashboardLayout";
import PageHeader from "./PageHeader";
import CalendarContext from "./CalendarContext";
import WeatherCard from "./WeatherCard";
import { apiGet, apiUrl } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";

export interface GmailFlight {
  airline: string;
  flight_number: string;
  departure_time: string | null;
  departure_date?: string | null;
  local_departure_time?: string | null;
  current_status: string | null;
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

const value = (data: unknown) => data === null || data === undefined || data === "" ? "Not Available" : String(data);
const dateTime = (data: string | null | undefined) => {
  if (!data) return "Not Available";
  const parsed = new Date(data);
  return Number.isNaN(parsed.getTime()) ? data : parsed.toLocaleString();
};

export default function McpCommandCenter() {
  const [bookings, setBookings] = useState<GmailBookings>({ flights: [], hotels: [] });
  const [gmailStatus, setGmailStatus] = useState("not_connected");
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const status = await apiGet<{status: string; configured: boolean}>("/gmail/status");
      setGmailStatus(status.status);
      setConfigured(status.configured);
      if (status.status === "connected") {
        const result = await apiGet<GmailBookings>("/gmail/bookings");
        setBookings({ flights: result.flights || [], hotels: result.hotels || [] });
      } else {
        setBookings({ flights: [], hotels: [] });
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
    if (result) window.history.replaceState(null, "", window.location.pathname);
  }, [refresh]);

  useEffect(() => {
    if (gmailStatus !== "connected") return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(true); }, 60_000);
    const onFocus = () => { void refresh(true); };
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [gmailStatus, refresh]);

  const nextFlight = [...bookings.flights].filter((flight) => flight.departure_time && !Number.isNaN(new Date(flight.departure_time).getTime())).sort((a, b) => new Date(a.departure_time!).getTime() - new Date(b.departure_time!).getTime()).find((flight) => new Date(flight.departure_time!).getTime() >= Date.now()) || bookings.flights[0];
  const destination = nextFlight?.destination || bookings.hotels[0]?.destination || "";
  const travelDate = nextFlight?.departure_date || bookings.hotels[0]?.check_in || null;

  return <DashboardLayout><div className="page-container">
    <PageHeader eyebrow="YOUR TRAVEL" title="Trip overview" description="Flight and hotel details from your connected Gmail account." action={<button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</button>} />
    <section className="panel spacer-top">
      <div className="panel-title-row"><div><h2 className="panel-title">Gmail bookings</h2><p className="panel-subtitle">Reads booking emails in the supported format.</p></div>
        {gmailStatus === "connected" ? <span className="status-pill status-success">Connected</span> : configured ? <a className="secondary-button button-small" href={apiUrl("/gmail/connect")}>Connect</a> : null}
      </div>
      {!configured && <p className="muted spacer-top">Configure Google OAuth to connect Gmail.</p>}
      {gmailStatus !== "connected" && configured && <p className="muted spacer-top">Connect Gmail to show bookings.</p>}
      {loading && <p className="muted spacer-top">Loading bookings…</p>}
      {error && <p className="error-text spacer-top">{error}</p>}
      {!loading && !error && gmailStatus === "connected" && !bookings.flights.length && !bookings.hotels.length && <p className="muted spacer-top">Not Available</p>}
      <div className="booking-detail-grid spacer-top">
        <section className="booking-detail-card"><div className="booking-detail-title"><Plane size={15} /><h3>Flight booking</h3></div>
          {bookings.flights.length ? bookings.flights.map((flight, index) => <dl className="trip-data-grid" key={`${flight.flight_number}-${index}`}>
            <div className="trip-data-item"><dt>Airline</dt><dd>{value(flight.airline)}</dd></div><div className="trip-data-item"><dt>Flight number</dt><dd>{value(flight.flight_number)}</dd></div><div className="trip-data-item"><dt>Origin</dt><dd>{value(flight.origin)}</dd></div><div className="trip-data-item"><dt>Destination</dt><dd>{value(flight.destination)}</dd></div><div className="trip-data-item"><dt>Departure</dt><dd>{flight.departure_time ? dateTime(flight.departure_time) : flight.departure_date || flight.local_departure_time ? [flight.departure_date, flight.local_departure_time].filter(Boolean).join(" ") : "Not Available"}</dd></div><div className="trip-data-item"><dt>Arrival</dt><dd>{flight.arrival_date || flight.arrival_time ? [flight.arrival_date, flight.arrival_time].filter(Boolean).join(" ") : "Not Available"}</dd></div><div className="trip-data-item"><dt>Booking reference</dt><dd>{value(flight.booking_reference)}</dd></div><div className="trip-data-item"><dt>Status</dt><dd>{value(flight.current_status)}</dd></div>
          </dl>) : <p className="muted">Not Available</p>}
        </section>
        <section className="booking-detail-card"><div className="booking-detail-title"><Hotel size={15} /><h3>Hotel booking</h3></div>
          {bookings.hotels.length ? bookings.hotels.map((hotel, index) => <dl className="trip-data-grid" key={`${hotel.source_email_id}-${index}`}>
            <div className="trip-data-item"><dt>Hotel</dt><dd>{value(hotel.hotel_name)}</dd></div><div className="trip-data-item"><dt>Destination</dt><dd>{value(hotel.destination)}</dd></div><div className="trip-data-item"><dt>Check in</dt><dd>{value(hotel.check_in)}</dd></div><div className="trip-data-item"><dt>Check out</dt><dd>{value(hotel.check_out)}</dd></div><div className="trip-data-item"><dt>Booking reference</dt><dd>{value(hotel.booking_reference)}</dd></div><div className="trip-data-item"><dt>Status</dt><dd>{value(hotel.booking_status)}</dd></div>
          </dl>) : <p className="muted">Not Available</p>}
        </section>
      </div>
    </section>
    <div className="mcp-grid spacer-top-lg"><WeatherCard destination={destination} targetDate={travelDate} /><CalendarContext compact bookings={bookings} /><section className="panel"><h2 className="panel-title">Packing list</h2><p className="panel-subtitle">A default list based on destination weather.</p><Link href="/dashboard/packing" className="secondary-button button-small spacer-top">Open packing list</Link></section></div>
  </div></DashboardLayout>;
}
