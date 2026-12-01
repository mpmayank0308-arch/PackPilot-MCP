"use client";

import { useEffect, useState } from "react";
import {
  fetchWeather,
  getWeatherDescription,
  WeatherData,
} from "@/lib/weather";
import type { WeatherData as DashboardWeatherData } from "../../types";
import styles from "./WeatherCard.module.css";

interface WeatherCardProps {
  destination?: string;
  targetDate?: string | null;
  onWeatherData?: (data: DashboardWeatherData | null) => void;
}

export default function WeatherCard({
  destination,
  targetDate,
  onWeatherData,
}: WeatherCardProps) {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadWeather() {
      if (!destination?.trim()) {
        setWeather(null);
        setError("No trip destination available.");
        onWeatherData?.(null);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const result = await fetchWeather(destination);

        if (!active) return;

        setWeather(result);

        // Convert weather into the existing dashboard data structure.
        const dashboardWeather: DashboardWeatherData = {
          destination: result.city,
          country: result.country,
          date: targetDate || undefined,
          weather: getWeatherDescription(result.weatherCode),
          temperature_max_c: result.forecast[0]?.maxTemp,
          temperature_min_c: result.forecast[0]?.minTemp,
          rain_probability_percent: result.forecast[0]?.precipitationChance,
          rainfall_mm: result.precipitation,
          maximum_wind_speed_kmh: result.windSpeed,
        };

        onWeatherData?.(dashboardWeather);
      } catch (err) {
        if (!active) return;

        const message =
          err instanceof Error
            ? err.message
            : "Unable to load destination weather.";

        setError(message);
        setWeather(null);
        onWeatherData?.(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadWeather();

    return () => {
      active = false;
    };
  }, [destination, targetDate, onWeatherData]);

  if (loading) {
    return (
      <section className={styles.card}>Loading destination weather...</section>
    );
  }

  if (error) {
    return (
      <section className={styles.card}>
        <h2>Destination Weather</h2>
        <p className={styles.error}>{error}</p>
      </section>
    );
  }

  if (!weather) return null;

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div>
          <h2>Destination Weather</h2>
          <p>
            {weather.city}, {weather.country}
          </p>
        </div>
        <span className={styles.weatherIcon}>
          {weather.isDay ? "☀️" : "🌙"}
        </span>
      </div>

      <div className={styles.current}>
        <div>
          <h3>{getWeatherDescription(weather.weatherCode)}</h3>
          <strong>{Math.round(weather.temperature)}°C</strong>
          <p>Feels like {Math.round(weather.feelsLike)}°C</p>
        </div>
      </div>

      <div className={styles.metrics}>
        <div>
          <span>Humidity</span>
          <strong>{weather.humidity}%</strong>
        </div>
        <div>
          <span>Wind</span>
          <strong>{weather.windSpeed} km/h</strong>
        </div>
        <div>
          <span>Precipitation</span>
          <strong>{weather.precipitation} mm</strong>
        </div>
      </div>

      <h3 className={styles.forecastTitle}>5-Day Forecast</h3>

      <div className={styles.forecast}>
        {weather.forecast.map((day) => (
          <div key={day.date} className={styles.forecastDay}>
            <span>
              {new Date(day.date + "T12:00:00").toLocaleDateString("en", {
                weekday: "short",
              })}
            </span>

            <span>{getWeatherDescription(day.weatherCode)}</span>

            <strong>
              {Math.round(day.maxTemp)}° / {Math.round(day.minTemp)}°
            </strong>

            <small>Rain: {day.precipitationChance}%</small>
          </div>
        ))}
      </div>

      <a
        className={styles.attribution}
        href="https://open-meteo.com/"
        target="_blank"
        rel="noreferrer"
      >
        Weather data by Open-Meteo
      </a>
    </section>
  );
}
