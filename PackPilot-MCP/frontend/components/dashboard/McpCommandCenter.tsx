"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CircleHelp,
  Plane,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { apiGet } from "../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../lib/utils";
import type {
  AuditSummary,
  DashboardSummary,
  EmailTripSummary,
  ExtractedTravelDetails,
  WeatherData,
} from "../../types";
import CollisionDetector from "../audits/CollisionDetector";
import DashboardLayout from "../layout/DashboardLayout";
import PageHeader from "./PageHeader";
import ReadinessScore from "./ReadinessScore";
import WeatherCard from "./WeatherCard";
import CalendarContext from "./CalendarContext";
import GmailContext from "./GmailContext";
import TasksContext from "./TasksContext";
import VoiceBriefing from "../voice/VoiceBriefing";

function visibleFields(details: ExtractedTravelDetails | null | undefined) {
  if (!details) return [];
  return Object.entries(details).filter(
    ([, value]) => typeof value === "string" || typeof value === "number",
  );
}

function DataDetails({
  details,
  exclude = [],
}: {
  details: ExtractedTravelDetails | null | undefined;
  exclude?: string[];
}) {
  const fields = visibleFields(details).filter(
    ([key]) => !exclude.includes(key),
  );
  if (fields.length === 0) {
    return (
      <p className="muted">No further fields were returned for this booking.</p>
    );
  }
  return (
    <dl className="trip-data-grid">
      {fields.map(([key, value]) => (
        <div className="trip-data-item" key={key}>
          <dt>{titleCase(key)}</dt>
          <dd>
            {key.endsWith("_date") || key === "check_in" || key === "check_out"
              ? formatDate(String(value))
              : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function McpCommandCenter() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [audits, setAudits] = useState<AuditSummary | null>(null);
  const [emailSummary, setEmailSummary] = useState<EmailTripSummary | null>(
    null,
  );
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [auditError, setAuditError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setSummaryError("");
    setAuditError("");
    const [dashboardResult, auditResult] = await Promise.allSettled([
      apiGet<DashboardSummary>("/dashboard/summary"),
      apiGet<AuditSummary>("/audits/summary"),
    ]);

    if (dashboardResult.status === "fulfilled") {
      setSummary(dashboardResult.value);
    } else {
      setSummaryError(
        getErrorMessage(
          dashboardResult.reason,
          "Dashboard data is unavailable.",
        ),
      );
    }

    if (auditResult.status === "fulfilled") {
      setAudits(auditResult.value);
    } else {
      setAuditError(
        getErrorMessage(auditResult.reason, "Audit summary is unavailable."),
      );
    }
    setLoading(false);
  }, []);

  const receiveEmailSummary = useCallback((data: EmailTripSummary | null) => {
    setEmailSummary(data);
  }, []);
  const receiveWeather = useCallback((data: WeatherData | null) => {
    setWeather(data);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const emailTrip =
    emailSummary?.status === "success" ? emailSummary.trip_summary : null;
  const trip = emailTrip ?? summary?.trip ?? null;
  const destination = trip?.destination || undefined;
  useEffect(() => {
    console.log("PACKPILOT WEATHER DEBUG:", {
      emailStatus: emailSummary?.status,
      emailDestination: emailSummary?.trip_summary?.destination,
      dashboardDestination: summary?.trip?.destination,
      finalDestination: destination,
    });
  }, [emailSummary, summary, destination]);
  const flight = trip?.flight;
  const hotel = trip?.hotel;
  const departureDate =
    emailTrip?.departure_date ||
    (typeof flight?.departure_date === "string" ? flight.departure_date : null);
  const readiness = summary?.readiness_score;
  const boundedReadiness =
    typeof readiness === "number"
      ? Math.max(0, Math.min(100, readiness))
      : null;
  const circumference = 2 * Math.PI * 44;
  const readinessOffset =
    boundedReadiness === null
      ? circumference
      : circumference * (1 - boundedReadiness / 100);
  const briefingReminders = [
    typeof flight?.status === "string"
      ? `Flight status reported by the API: ${titleCase(flight.status)}.`
      : "",
    typeof flight?.delay_minutes === "number" && flight.delay_minutes > 0
      ? `A delay of ${flight.delay_minutes} minutes was reported.`
      : "",
    typeof audits?.collisions === "number" && audits.collisions > 0
      ? `${audits.collisions} schedule conflict checks require review.`
      : typeof audits?.total_checks === "number"
        ? "No schedule conflicts were reported by completed checks."
        : "",
    summary?.checklist?.packing_list === true
      ? "A packing list has been generated."
      : summary?.checklist?.packing_list === false
        ? "A packing list has not been generated."
        : "",
    weather?.weather ? `Destination weather: ${weather.weather}.` : "",
    typeof weather?.temperature_max_c === "number"
      ? `Forecast high: ${weather.temperature_max_c} degrees Celsius.`
      : "",
  ].filter(Boolean);
  const briefingText = [
    "Your PackPilot travel briefing is ready.",
    destination
      ? `Destination: ${destination}.`
      : "Destination is not available from the current API.",
    departureDate
      ? `Departure date: ${formatDate(departureDate)}.`
      : "Departure date is not available from the current API.",
    typeof readiness === "number"
      ? `Readiness score: ${readiness} percent.`
      : "Readiness score is not available.",
    ...briefingReminders,
    "No confirmed calendar change is reported by the current API.",
  ].join(" ");

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="EMAIL-DRIVEN TRAVEL OPERATIONS"
          title="Trip command center"
          description="Extracted bookings, schedule checks, and readiness—using data returned by your connected services."
          action={
            <div className="header-actions">
              <button
                className="secondary-button"
                onClick={() => void loadDashboard()}
                disabled={loading}
              >
                <RefreshCw size={14} className={loading ? "spin" : ""} />
                Refresh overview
              </button>
            </div>
          }
        />

        {summaryError && (
          <div className="notice notice-error spacer-top">
            <AlertTriangle size={15} />
            <span>
              {summaryError} Readiness and trip metrics remain unavailable until
              the API responds.
            </span>
          </div>
        )}

        <section
          className="command-hero-grid"
          aria-label="Trip overview and readiness"
        >
          <article className="panel trip-overview-card">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">CURRENT TRIP · BACKEND SUMMARY</p>
                <h2 className="trip-destination">
                  {destination || "No trip discovered yet"}
                </h2>
                <p className="panel-subtitle">
                  {destination
                    ? "Trip summary returned by the existing email and dashboard APIs."
                    : emailSummary?.status === "pending"
                      ? emailSummary.message ||
                        "No extracted flight or hotel records are available."
                      : "A live inbox scan and trip grouping are not exposed by the current API."}
                </p>
              </div>
              <span
                className={`status-pill ${destination ? "status-success" : "status-neutral"}`}
              >
                {loading
                  ? "Loading"
                  : destination
                    ? "Trip data found"
                    : "Awaiting extracted data"}
              </span>
            </div>

            <div className="trip-route-banner">
              <span className="route-endpoint">
                {typeof flight?.origin === "string"
                  ? flight.origin
                  : "Origin not returned"}
              </span>
              <span className="route-line">
                <Plane size={16} />
              </span>
              <span className="route-endpoint">
                {destination || "Destination not returned"}
              </span>
            </div>

            <div className="trip-summary-meta">
              <div>
                <span>Trip ID</span>
                <strong>Not returned by API</strong>
              </div>
              <div>
                <span>Departure</span>
                <strong>
                  {departureDate ? formatDate(departureDate) : "Not returned"}
                </strong>
              </div>
              <div>
                <span>Flight</span>
                <strong>
                  {typeof flight?.flight_number === "string"
                    ? flight.flight_number
                    : "Not returned"}
                </strong>
              </div>
              <div>
                <span>Flight status</span>
                <strong>
                  {typeof flight?.status === "string"
                    ? titleCase(flight.status)
                    : "Not returned"}
                </strong>
              </div>
              <div>
                <span>Departure time</span>
                <strong>
                  {typeof flight?.departure_time === "string"
                    ? flight.departure_time
                    : "Not returned"}
                </strong>
              </div>
              <div>
                <span>Arrival time</span>
                <strong>
                  {typeof flight?.arrival_time === "string"
                    ? flight.arrival_time
                    : "Not returned"}
                </strong>
              </div>
              <div>
                <span>FastMCP status</span>
                <strong>Not exposed by API</strong>
              </div>
            </div>

            {typeof flight?.delay_minutes === "number" &&
              flight.delay_minutes > 0 && (
                <div className="notice notice-warning spacer-top">
                  <AlertTriangle size={15} />
                  Delay reported by source: {flight.delay_minutes} minutes.
                </div>
              )}

            <div className="booking-detail-grid spacer-top">
              <section className="booking-detail-card">
                <div className="booking-detail-title">
                  <Plane size={15} />
                  <h3>Flight booking</h3>
                </div>
                {flight ? (
                  <DataDetails
                    details={flight}
                    exclude={["email_id", "source", "subject", "sender"]}
                  />
                ) : (
                  <p className="muted">No flight booking was returned.</p>
                )}
              </section>
              <section className="booking-detail-card">
                <div className="booking-detail-title">
                  <CalendarDays size={15} />
                  <h3>Hotel booking</h3>
                </div>
                {hotel ? (
                  <DataDetails
                    details={hotel}
                    exclude={["email_id", "source", "subject", "sender"]}
                  />
                ) : (
                  <p className="muted">No hotel booking was returned.</p>
                )}
              </section>
            </div>
            <Link
              href="/dashboard/trips"
              className="secondary-button button-small spacer-top"
            >
              Open trip workspace <ArrowRight size={13} />
            </Link>
          </article>

          <section className="panel readiness-panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">TRAVEL READINESS</p>
                <h2 className="panel-title">Trip readiness</h2>
              </div>
              <span
                className={`status-pill ${audits?.collisions ? "status-danger" : "status-neutral"}`}
              >
                {auditError
                  ? "Audit unavailable"
                  : audits?.collisions
                    ? "Conflict detected"
                    : "Audit status"}
              </span>
            </div>

            <div className="readiness-ring-wrap">
              <svg
                className="readiness-ring"
                viewBox="0 0 112 112"
                role="img"
                aria-label={
                  boundedReadiness === null
                    ? "Readiness score unavailable"
                    : `Readiness ${boundedReadiness} percent`
                }
              >
                <circle
                  className="readiness-ring-track"
                  cx="56"
                  cy="56"
                  r="44"
                />
                <circle
                  className="readiness-ring-value"
                  cx="56"
                  cy="56"
                  r="44"
                  strokeDasharray={circumference}
                  strokeDashoffset={readinessOffset}
                />
              </svg>
              <div className="readiness-ring-label">
                <strong>
                  {loading
                    ? "…"
                    : boundedReadiness === null
                      ? "—"
                      : `${boundedReadiness}%`}
                </strong>
                <span>ready</span>
              </div>
            </div>

            <div className="readiness-facts">
              <div>
                <AlertTriangle size={15} />
                <span>Schedule collisions</span>
                <strong>
                  {auditError ? "—" : (audits?.collisions ?? "—")}
                </strong>
              </div>
              <div>
                <CircleHelp size={15} />
                <span>Packing list</span>
                <strong>
                  {summary?.checklist?.packing_list === undefined
                    ? "Unknown"
                    : summary.checklist.packing_list
                      ? "Generated"
                      : "Needed"}
                </strong>
              </div>
              <div>
                <ShieldCheck size={15} />
                <span>Completed audits</span>
                <strong>
                  {auditError ? "—" : (audits?.total_checks ?? "—")}
                </strong>
              </div>
              <div>
                <CheckCircle2 size={15} />
                <span>Clear checks</span>
                <strong>
                  {auditError ? "—" : (audits?.clear_checks ?? "—")}
                </strong>
              </div>
            </div>
            <Link
              href="/dashboard/readiness"
              className="secondary-button button-small full-width spacer-top"
            >
              View readiness details
            </Link>
          </section>
        </section>

        <section className="command-metrics" aria-label="Trip metrics">
          <article className="command-metric-card">
            <span className="metric-label">Flight window</span>
            <strong>
              {typeof flight?.flight_number === "string"
                ? flight.flight_number
                : "Not returned"}
            </strong>
            <span>
              {typeof flight?.departure_time === "string"
                ? `Departs ${flight.departure_time}`
                : "Flight timing not returned"}
            </span>
          </article>
          <article className="command-metric-card">
            <span className="metric-label">Hotel stay</span>
            <strong>
              {typeof hotel?.hotel_name === "string"
                ? hotel.hotel_name
                : "Not returned"}
            </strong>
            <span>
              {typeof hotel?.check_in === "string"
                ? `Check-in ${formatDate(hotel.check_in)}`
                : "Hotel / city ETA not returned"}
            </span>
          </article>
          <article className="command-metric-card">
            <span className="metric-label">Destination weather</span>
            <strong>{weather?.weather || "Not returned"}</strong>
            <span>
              {typeof weather?.temperature_max_c === "number"
                ? `High ${weather.temperature_max_c}°C`
                : "Forecast unavailable"}
            </span>
          </article>
          <article className="command-metric-card">
            <span className="metric-label">Active collisions</span>
            <strong>
              {auditError
                ? "Unavailable"
                : (audits?.collisions ?? "Not returned")}
            </strong>
            <span>
              {audits?.total_checks
                ? `From ${audits.total_checks} audit checks`
                : "No checks have been run"}
            </span>
          </article>
        </section>

        <div className="section-heading">
          <div>
            <p className="eyebrow">CONNECTED SOURCES</p>
            <h2>MCP integrations</h2>
          </div>
          <span className="muted">
            Statuses reflect available API responses
          </span>
        </div>

        <section className="mcp-grid" aria-label="Connected MCP sources">
          <GmailContext onTripSummary={receiveEmailSummary} />
          <CalendarContext compact />
          <TasksContext />
          <WeatherCard destination={destination ?? ""} />
        </section>

        <div className="section-heading">
          <div>
            <p className="eyebrow">PERSONALIZED UPDATE</p>
            <h2>Departure briefing</h2>
          </div>
          <span className="muted">Script facts come from current API data</span>
        </div>
        <VoiceBriefing
          destination={destination}
          departureDate={departureDate}
          readinessScore={boundedReadiness}
          reminders={briefingReminders}
          fallbackText={briefingText}
        />

        <div className="section-heading">
          <div>
            <p className="eyebrow">SCHEDULE AUDIT</p>
            <h2>Conflict monitoring</h2>
          </div>
          <Link href="/dashboard/audits" className="ghost-button button-small">
            Open audit review <ArrowRight size={13} />
          </Link>
        </div>
        {auditError && <p className="error-text">{auditError}</p>}
        <CollisionDetector compact />
      </div>
    </DashboardLayout>
  );
}
