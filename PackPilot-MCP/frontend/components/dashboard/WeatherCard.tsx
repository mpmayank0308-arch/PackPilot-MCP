"use client";

import { useEffect, useState } from "react";
import { apiGet } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";
import type { WeatherData } from "../../types";
import styles from "./WeatherCard.module.css";

interface WeatherCardProps {
  destination?: string;
  targetDate?: string | null;
  onWeatherData?: (data: WeatherData | null) => void;
}

export default function WeatherCard({ destination, targetDate, onWeatherData }: WeatherCardProps) {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!destination) {
      setWeather(null);
      setError("");
      onWeatherData?.(null);
      return;
    }
    setLoading(true);
    const query = new URLSearchParams({ destination });
    if (targetDate) query.set("target_date", targetDate.slice(0, 10));
    apiGet<{ data: WeatherData }>(`/weather/?${query}`)
      .then(({ data }) => {
        if (!active) return;
        setWeather(data);
        setError("");
        onWeatherData?.(data);
      })
      .catch((reason) => {
        if (!active) return;
        setWeather(null);
        setError(getErrorMessage(reason, "Weather is unavailable."));
        onWeatherData?.(null);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [destination, targetDate, onWeatherData]);

  return <section className={styles.card}>
    <h2>Destination Weather</h2>
    {!destination && <p className="muted">Not Available</p>}
    {loading && <p className="muted">Loading weather…</p>}
    {error && <p className="error-text">{error}</p>}
    {weather && !loading && <>
      <p>{weather.destination} · {weather.date}</p>
      <div className={styles.current}><div><h3>{weather.weather || "Not Available"}</h3><strong>{weather.temperature_max_c === undefined || weather.temperature_max_c === null ? "Not Available" : `${weather.temperature_max_c}°C`}</strong><p>Low {weather.temperature_min_c === undefined || weather.temperature_min_c === null ? "Not Available" : `${weather.temperature_min_c}°C`}</p></div></div>
      <div className={styles.metrics}>
        <div><span>Rain chance</span><strong>{weather.rain_probability_percent === undefined || weather.rain_probability_percent === null ? "Not Available" : `${weather.rain_probability_percent}%`}</strong></div>
        <div><span>Rainfall</span><strong>{weather.rainfall_mm === undefined || weather.rainfall_mm === null ? "Not Available" : `${weather.rainfall_mm} mm`}</strong></div>
        <div><span>Wind</span><strong>{weather.maximum_wind_speed_kmh === undefined || weather.maximum_wind_speed_kmh === null ? "Not Available" : `${weather.maximum_wind_speed_kmh} km/h`}</strong></div>
      </div>
      <p className="source-reference">Source: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></p>
    </>}
  </section>;
}
