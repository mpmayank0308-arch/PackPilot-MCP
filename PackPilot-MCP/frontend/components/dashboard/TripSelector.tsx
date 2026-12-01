"use client";

import { MapPin } from "lucide-react";
import type { Trip } from "../../types";

export default function TripSelector({
  trips,
  selectedTripId,
  onSelect,
}: {
  trips: Trip[];
  selectedTripId: string;
  onSelect: (tripId: string) => void;
}) {
  return (
    <label className="trip-selector">
      <span className="stat-icon"><MapPin size={14} /></span>
      <span className="sr-only">Select active trip</span>
      <select value={selectedTripId} onChange={(event) => onSelect(event.target.value)} aria-label="Select active trip">
        <option value="">Select an active trip</option>
        {trips.map((trip, index) => {
          const id = String(trip.id ?? index);
          return (
            <option key={id} value={id}>
              {trip.trip_name || trip.name || trip.destination || `Trip ${index + 1}`}
            </option>
          );
        })}
      </select>
    </label>
  );
}