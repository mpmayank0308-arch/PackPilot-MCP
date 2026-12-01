"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, CircleHelp, Luggage, PackageCheck, Sparkles } from "lucide-react";
import { apiGet, apiPost } from "../../lib/api";
import { formatDate, getErrorMessage } from "../../lib/utils";
import type { GmailBookings } from "../dashboard/McpCommandCenter";
import type { WeatherData } from "../../types";
import AnimatedNumber from "../ui/AnimatedNumber";

interface PackingItem {
  item: string;
  quantity: number;
  category: string;
}

interface PackingListData {
  destination: string;
  duration_days: number;
  purpose: string;
  packing_list: PackingItem[];
  total_items: number;
}

interface PackingResponse {
  message?: string;
  data?: unknown;
}

function isPackingListData(value: unknown): value is PackingListData {
  if (typeof value !== "object" || value === null || !("packing_list" in value)) {
    return false;
  }
  const data = value as Partial<PackingListData>;
  return (
    typeof data.destination === "string" &&
    typeof data.duration_days === "number" &&
    typeof data.purpose === "string" &&
    typeof data.total_items === "number" &&
    Array.isArray(data.packing_list) &&
    data.packing_list.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        "item" in item &&
        typeof item.item === "string" &&
        "category" in item &&
        typeof item.category === "string" &&
        "quantity" in item &&
        typeof item.quantity === "number",
    )
  );
}

export default function PackingChecklist() {
  const [destination, setDestination] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [purpose, setPurpose] = useState("leisure");
  const [weather, setWeather] = useState("unknown");
  const [packingData, setPackingData] = useState<PackingListData | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [activeCategory, setActiveCategory] = useState("All");
  const [loadingTrip, setLoadingTrip] = useState(true);
  const [tripNotice, setTripNotice] = useState("");
  const [responseMessage, setResponseMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const storageKey = useMemo(() => {
    if (!packingData) return "";
    return `packpilot_packing_${packingData.destination.toLowerCase()}_${departureDate || "nodate"}_${packingData.purpose.toLowerCase()}`;
  }, [packingData, departureDate]);

  function restoreChecked(data: PackingListData, depDate: string): Set<number> {
    try {
      const key = `packpilot_packing_${data.destination.toLowerCase()}_${depDate || "nodate"}_${data.purpose.toLowerCase()}`;
      const raw = window.localStorage.getItem(key);
      if (!raw) return new Set();
      const saved = new Set(JSON.parse(raw) as string[]);
      const restored = new Set<number>();
      data.packing_list.forEach((item, index) => {
        if (saved.has(`${item.category}:${item.item}`)) {
          restored.add(index);
        }
      });
      return restored;
    } catch {
      return new Set();
    }
  }

  const categories = useMemo(
    () => [...new Set(packingData?.packing_list.map((item) => item.category) ?? [])],
    [packingData],
  );
  const totalItems = packingData?.packing_list.length ?? 0;
  const completion = totalItems
    ? Math.round((checked.size / totalItems) * 100)
    : 0;

  useEffect(() => {
    let active = true;
    void apiGet<{ status?: string }>("/gmail/status")
      .then(async (status) => {
        if (!active) return;
        if (status.status !== "connected") {
          setTripNotice("Not Available. Connect Gmail or enter trip details to generate a list.");
          return;
        }
        const response = await apiGet<GmailBookings>("/gmail/bookings");
        if (!active) return;
        const flight = response.flights?.[0];
        const hotel = response.hotels?.[0];
        const city = flight?.destination || hotel?.destination;
        const start = flight?.departure_date || hotel?.check_in;
        if (!city || !start) { setTripNotice("Not Available. Enter trip details to generate a list."); return; }
        setDestination(city);
        setDepartureDate(start);
        setReturnDate(hotel?.check_out || "");
        let conditions = "unknown";
        try {
          const query = new URLSearchParams({ destination: city, target_date: start });
          const result = await apiGet<{data: WeatherData}>(`/weather/?${query}`);
          if (!active) return;
          conditions = [result.data.weather, typeof result.data.temperature_max_c === "number" && result.data.temperature_max_c >= 30 ? "hot" : "", typeof result.data.temperature_min_c === "number" && result.data.temperature_min_c <= 12 ? "cold" : ""].filter(Boolean).join(" ");
          setWeather(conditions);
        } catch (reason) {
          if (active) setTripNotice(`Weather unavailable: ${getErrorMessage(reason, "forecast unavailable")}. Basic essentials are shown.`);
        }
        const generated = await apiPost<PackingResponse>("/packing/generate", {destination: city, departure_date: start, return_date: hotel?.check_out || null, purpose: "leisure", weather: conditions});
        if (active && isPackingListData(generated.data)) { setPackingData(generated.data); setChecked(restoreChecked(generated.data, start)); setActiveCategory("All"); }
      })
      .catch((reason: unknown) => {
        if (active) {
          setTripNotice(getErrorMessage(reason, "Gmail bookings are unavailable."));
        }
      })
      .finally(() => {
        if (active) setLoadingTrip(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function toggleItem(index: number) {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      if (storageKey && packingData) {
        try {
          const labels = Array.from(next)
            .map((idx) => packingData.packing_list[idx])
            .filter(Boolean)
            .map((item) => `${item.category}:${item.item}`);
          window.localStorage.setItem(storageKey, JSON.stringify(labels));
        } catch {
          // Ignore storage quota errors.
        }
      }
      return next;
    });
  }

  async function generateList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResponseMessage("");
    try {
      const result = await apiPost<PackingResponse>("/packing/generate", {
        destination,
        departure_date: departureDate,
        return_date: returnDate || null,
        purpose,
        weather,
      });
      if (!isPackingListData(result.data)) {
        throw new Error("The packing API response did not include a valid packing list.");
      }
      setPackingData(result.data);
      setChecked(restoreChecked(result.data, departureDate));
      setActiveCategory("All");
      setResponseMessage(result.message || "Packing list returned by the API.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The packing list could not be generated."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="packing-page-grid">
      <section className="panel">
        <div className="panel-title-row">
          <div>
            <p className="eyebrow">API-GENERATED CHECKLIST</p>
            <h2 className="panel-title">Packing progress</h2>
            <p className="panel-subtitle">Checklist items come from the packing API; checkmarks persist locally per trip.</p>
          </div>
          <span className="stat-icon"><PackageCheck size={17} /></span>
        </div>

        {loadingTrip && <p className="muted spacer-top">Loading extracted trip details…</p>}
        {!loadingTrip && tripNotice && <div className="notice spacer-top"><CircleHelp size={15} />{tripNotice}</div>}
        {packingData && (
          <>
            <div className="list-row spacer-top">
              <div>
                <p className="list-row-title">{packingData.destination}</p>
                <p className="list-row-detail">{packingData.duration_days} day trip · {packingData.total_items} returned items · {packingData.purpose}</p>
              </div>
              <strong><AnimatedNumber value={completion} suffix="%" /></strong>
            </div>
            <div className="progress-track spacer-top"><div className="progress-fill" style={{ width: `${completion}%` }} /></div>
            <p className="muted spacer-top">Completed {checked.size} of {totalItems} checklist entries.</p>
            <div className="home-route-selector spacer-top" role="tablist" aria-label="Filter packing categories">
              {["All", ...categories].map((category, idx) => (
                <button
                  key={category}
                  type="button"
                  data-tab-tone={idx === 0 ? "cyan" : idx % 3 === 1 ? "sand" : idx % 3 === 2 ? "mint" : "sky"}
                  className={`home-route-tab ${activeCategory === category ? "is-active" : ""}`}
                  onClick={() => setActiveCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>
            {(activeCategory === "All" ? categories : categories.filter((c) => c === activeCategory)).map((category) => (
              <div className="spacer-top" key={category}>
                <p className="eyebrow">{category.toUpperCase()}</p>
                {packingData.packing_list.map((item, index) => item.category === category && (
                  <div className="check-row" key={`${category}-${item.item}-${index}`}>
                    <input
                      id={`packing-item-${index}`}
                      type="checkbox"
                      checked={checked.has(index)}
                      onChange={() => toggleItem(index)}
                    />
                    <label htmlFor={`packing-item-${index}`}>{item.item} <span className="muted">× {item.quantity}</span></label>
                    {checked.has(index) && <Check size={15} color="var(--mint)" />}
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
        {!packingData && !loading && (
          <div className="empty-state">
            <div><div className="empty-state-icon"><Luggage size={18} /></div><p>Generate a list to display and check off items returned by the packing API.</p></div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <div><p className="eyebrow">PACKING ASSISTANT</p><h2 className="panel-title">Generate a trip list</h2><p className="panel-subtitle">Trip details are prefilled from extracted email data when available.</p></div>
          <span className="stat-icon"><Luggage size={17} /></span>
        </div>
        <form className="form-grid spacer-top" onSubmit={generateList}>
          <div className="field field-wide"><label htmlFor="packing-destination">Destination</label><input id="packing-destination" value={destination} onChange={(event) => setDestination(event.target.value)} required /></div>
          <div className="field"><label htmlFor="packing-departure">Departure date</label><input id="packing-departure" type="date" value={departureDate} onChange={(event) => setDepartureDate(event.target.value)} required /></div>
          <div className="field"><label htmlFor="packing-return">Return date (optional)</label><input id="packing-return" type="date" min={departureDate} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} /></div>
          <div className="field"><label htmlFor="packing-purpose">Purpose</label><select id="packing-purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)}><option value="leisure">Leisure</option><option value="business">Business</option><option value="family">Family</option><option value="other">Other</option></select></div>
          <div className="field"><label htmlFor="packing-weather">Weather context</label><input id="packing-weather" value={weather} onChange={(event) => setWeather(event.target.value)} placeholder="unknown" /></div>
          <button type="submit" className="primary-button field-wide" disabled={loading || loadingTrip}>{loading ? "Generating…" : <><Sparkles size={15} /> Generate list</>}</button>
        </form>
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        {responseMessage && <div className="notice notice-success spacer-top">{responseMessage}</div>}
        {packingData && <p className="source-reference">Dates: {departureDate ? formatDate(departureDate) : "Not Available"}{returnDate ? ` – ${formatDate(returnDate)}` : ""}. Weather: {weather === "unknown" ? "Not Available" : weather}.</p>}
      </section>
    </div>
  );
}
