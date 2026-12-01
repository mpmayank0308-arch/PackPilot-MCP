"use client";

import { useEffect, useState } from "react";
import { apiGet, ApiRequestError } from "../../lib/api";

type GmailFlight = {
  airline: string;
  flight_number: string;
  departure_time: string;
  current_status: string;
};

export default function GmailFlights() {
  const [flights, setFlights] = useState<GmailFlight[]>([]);
  const [message, setMessage] = useState("Loading Gmail flights…");

  useEffect(() => {
    apiGet<{ flights: GmailFlight[] }>("/gmail/flights")
      .then(({ flights }) => {
        setFlights(flights);
        setMessage(flights.length ? "" : "No flight bookings found in Gmail.");
      })
      .catch((error: unknown) => {
        setMessage(error instanceof ApiRequestError && error.status === 409
          ? "Connect Gmail to show flight bookings."
          : "Gmail flights are unavailable.");
      });
  }, []);

  if (message) return <p className="muted">{message}</p>;

  return <dl className="trip-data-grid">
    {flights.map((flight, index) => <div className="trip-data-item" key={`${flight.flight_number}-${flight.departure_time}-${index}`}>
      <dt>{flight.airline} · {flight.flight_number}</dt>
      <dd>Departs {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(flight.departure_time))} · {flight.current_status}</dd>
    </div>)}
  </dl>;
}
