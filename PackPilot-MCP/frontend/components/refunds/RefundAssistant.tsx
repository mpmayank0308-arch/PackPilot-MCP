"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  Pencil,
  Phone,
  Plane,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiGet, apiPatch, apiPost } from "../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../lib/utils";
import type { GmailBookings, GmailFlight } from "../dashboard/McpCommandCenter";
import type { RefundAssessment, RefundClaim, RefundClaimStatus } from "../../types";
import ElevenLabsSummaryCard, { type VoiceSummaryPayload } from "../voice/ElevenLabsSummaryCard";

const STATUS_OPTIONS: Array<{ value: RefundClaimStatus; label: string }> = [
  { value: "eligible", label: "Eligible" },
  { value: "submitted", label: "Submitted" },
  { value: "follow_up", label: "Follow-up" },
  { value: "refunded", label: "Refunded" },
];

const DELAY_PRESETS = [
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
  { label: "3h", minutes: 180 },
  { label: "6h", minutes: 360 },
];

export default function RefundAssistant() {
  const [flights, setFlights] = useState<GmailFlight[]>([]);
  const [claims, setClaims] = useState<RefundClaim[]>([]);
  const [airline, setAirline] = useState("");
  const [flightNumber, setFlightNumber] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [currentStatus, setCurrentStatus] = useState("scheduled");
  const [delayMinutes, setDelayMinutes] = useState("0");
  const [showEditor, setShowEditor] = useState(false);

  const [assessment, setAssessment] = useState<RefundAssessment | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [savingClaim, setSavingClaim] = useState(false);
  const [updatingClaimId, setUpdatingClaimId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const runAssessment = useCallback(
    async (
      payload: {
        airline: string;
        flight_number: string;
        departure_date?: string;
        origin?: string;
        destination?: string;
        booking_reference?: string;
        current_status: string;
        delay_minutes: number;
      },
      checkLive = false,
    ) => {
      if (!payload.airline.trim() || !payload.flight_number.trim()) return;
      setAssessing(true);
      setError("");
      setNotice("");
      try {
        const result = await apiPost<RefundAssessment>("/refunds/assess", {
          airline: payload.airline.trim(),
          flight_number: payload.flight_number.trim(),
          departure_date: payload.departure_date || null,
          origin: payload.origin || null,
          destination: payload.destination || null,
          booking_reference: payload.booking_reference || null,
          current_status: payload.current_status || "scheduled",
          delay_minutes: Math.max(0, Number(payload.delay_minutes) || 0),
          check_live: checkLive,
        });
        setAssessment(result);
        setCurrentStatus(result.flight.status || payload.current_status);
        setDelayMinutes(String(result.flight.delay_minutes ?? payload.delay_minutes ?? 0));
        if (result.live_error) {
          setNotice(`Live status note: ${result.live_error}`);
        } else if (result.live_checked) {
          setNotice("Live flight status synced from Aviationstack.");
        }
      } catch (reason: unknown) {
        setError(getErrorMessage(reason, "Could not assess refund eligibility."));
      } finally {
        setAssessing(false);
      }
    },
    [],
  );

  const selectFlight = useCallback(
    (flight: GmailFlight, autoAssess = true) => {
      const nextAirline = flight.airline || "";
      const nextNum = flight.flight_number || "";
      const nextDate = flight.departure_date || "";
      const nextOrigin = flight.origin || "";
      const nextDest = flight.destination || "";
      const nextPnr = flight.booking_reference || "";
      const nextStatus = (flight.current_status || "scheduled").toLowerCase();
      const nextDelay =
        typeof flight.delay_minutes === "number"
          ? flight.delay_minutes
          : nextStatus === "delayed"
            ? 180
            : 0;

      setAirline(nextAirline);
      setFlightNumber(nextNum);
      setDepartureDate(nextDate);
      setOrigin(nextOrigin);
      setDestination(nextDest);
      setBookingRef(nextPnr);
      setCurrentStatus(nextStatus);
      setDelayMinutes(String(nextDelay));

      if (autoAssess && nextAirline && nextNum) {
        void runAssessment({
          airline: nextAirline,
          flight_number: nextNum,
          departure_date: nextDate,
          origin: nextOrigin,
          destination: nextDest,
          booking_reference: nextPnr,
          current_status: nextStatus,
          delay_minutes: nextDelay,
        });
      }
    },
    [runAssessment],
  );

  const loadData = useCallback(async () => {
    setLoadingInit(true);
    setError("");
    const [gmailStatusRes, claimsRes] = await Promise.allSettled([
      apiGet<{ status?: string }>("/gmail/status"),
      apiGet<{ claims?: RefundClaim[] }>("/refunds/claims"),
    ]);

    if (claimsRes.status === "fulfilled") {
      setClaims(Array.isArray(claimsRes.value.claims) ? claimsRes.value.claims : []);
    }

    let loadedFlights: GmailFlight[] = [];
    if (gmailStatusRes.status === "fulfilled" && gmailStatusRes.value.status === "connected") {
      try {
        const bookings = await apiGet<GmailBookings>("/gmail/bookings");
        loadedFlights = bookings.flights || [];
        setFlights(loadedFlights);
      } catch {
        setFlights([]);
      }
    }

    const params = new URLSearchParams(window.location.search);
    const qAirline = params.get("airline") || "";
    const qFlight = params.get("flight") || "";
    const matched = loadedFlights.find(
      (f) =>
        (qFlight && f.flight_number?.toLowerCase() === qFlight.toLowerCase()) ||
        (qAirline && f.airline?.toLowerCase() === qAirline.toLowerCase()),
    );
    const prioritized =
      matched ||
      loadedFlights.find((f) =>
        ["cancelled", "canceled", "delayed"].includes((f.current_status || "").toLowerCase()),
      ) ||
      loadedFlights[0];

    if (prioritized) {
      setShowEditor(false);
      selectFlight(prioritized, true);
    } else if (qAirline || qFlight) {
      setShowEditor(true);
      setAirline(qAirline);
      setFlightNumber(qFlight);
      if (qAirline && qFlight) {
        void runAssessment({
          airline: qAirline,
          flight_number: qFlight,
          current_status: "delayed",
          delay_minutes: 180,
        });
      }
    } else {
      setShowEditor(true);
    }

    setLoadingInit(false);
  }, [runAssessment, selectFlight]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleStatusQuickSwitch(nextStatus: "scheduled" | "delayed" | "cancelled") {
    const nextDelay =
      nextStatus === "delayed"
        ? Math.max(60, Number(delayMinutes) || 180)
        : 0;
    setCurrentStatus(nextStatus);
    setDelayMinutes(String(nextDelay));
    if (airline.trim() && flightNumber.trim()) {
      void runAssessment({
        airline,
        flight_number: flightNumber,
        departure_date: departureDate,
        origin,
        destination,
        booking_reference: bookingRef,
        current_status: nextStatus,
        delay_minutes: nextDelay,
      });
    }
  }

  function handleDelayPreset(minutes: number) {
    setCurrentStatus("delayed");
    setDelayMinutes(String(minutes));
    if (airline.trim() && flightNumber.trim()) {
      void runAssessment({
        airline,
        flight_number: flightNumber,
        departure_date: departureDate,
        origin,
        destination,
        booking_reference: bookingRef,
        current_status: "delayed",
        delay_minutes: minutes,
      });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAssessment(
      {
        airline,
        flight_number: flightNumber,
        departure_date: departureDate,
        origin,
        destination,
        booking_reference: bookingRef,
        current_status: currentStatus,
        delay_minutes: Number(delayMinutes) || 0,
      },
      false,
    );
    setShowEditor(false);
  }

  async function copyClaimKit() {
    if (!assessment) return;
    try {
      await navigator.clipboard.writeText(
        `${assessment.claim_kit.subject}\n\n${assessment.claim_kit.body}`,
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not access clipboard. Copy the claim text manually.");
    }
  }

  async function trackClaim() {
    if (!assessment) return;
    setSavingClaim(true);
    setError("");
    try {
      const response = await apiPost<{ claim: RefundClaim }>("/refunds/claims", {
        airline: assessment.flight.airline,
        flight_number: assessment.flight.flight_number,
        booking_reference: assessment.flight.booking_reference || null,
        origin: assessment.flight.origin || null,
        destination: assessment.flight.destination || null,
        departure_date: assessment.flight.departure_date || null,
        disruption_type: assessment.eligibility.disruption_type,
        delay_minutes: assessment.flight.delay_minutes,
        claim_status: assessment.eligibility.eligible ? "eligible" : "follow_up",
        notes: assessment.eligibility.headline,
      });
      setClaims((prev) => [response.claim, ...prev.filter((c) => c.id !== response.claim.id)]);
      setNotice("Refund claim added to your tracker below.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Could not save refund claim."));
    } finally {
      setSavingClaim(false);
    }
  }

  async function changeClaimStatus(claimId: string, nextStatus: RefundClaimStatus) {
    setUpdatingClaimId(claimId);
    setError("");
    try {
      const response = await apiPatch<{ claim: RefundClaim }>(`/refunds/claims/${claimId}`, {
        claim_status: nextStatus,
      });
      setClaims((prev) => prev.map((c) => (c.id === claimId ? response.claim : c)));
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Could not update claim status."));
    } finally {
      setUpdatingClaimId(null);
    }
  }

  return (
    <div className="refund-assistant-stack">
      {error && (
        <div className="notice notice-error">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && <div className="notice">{notice}</div>}

      {/* 1. Flight Context & Disruption Switcher Bar */}
      <section className="panel refund-command-bar">
        <div className="refund-command-top">
          <div className="refund-flight-identity">
            <span className="stat-icon">
              <Plane size={17} />
            </span>
            <div>
              <p className="eyebrow">ACTIVE FLIGHT CONTEXT</p>
              <h2 className="refund-flight-title">
                {airline && flightNumber
                  ? `${assessment?.guide.airline_name || airline} · ${flightNumber}`
                  : "Enter or select a flight"}
              </h2>
              {airline && flightNumber && (
                <p className="refund-flight-meta">
                  <span>{origin || "Origin"} → {destination || "Destination"}</span>
                  {bookingRef && <span>PNR {bookingRef}</span>}
                  {departureDate && <span>{formatDate(departureDate)}</span>}
                </p>
              )}
            </div>
          </div>

          <div className="refund-toolbar-actions">
            <button
              type="button"
              className="secondary-button button-small"
              disabled={assessing || !airline || !flightNumber}
              onClick={() =>
                void runAssessment(
                  {
                    airline,
                    flight_number: flightNumber,
                    departure_date: departureDate,
                    origin,
                    destination,
                    booking_reference: bookingRef,
                    current_status: currentStatus,
                    delay_minutes: Number(delayMinutes) || 0,
                  },
                  true,
                )
              }
            >
              <RefreshCw size={13} className={assessing ? "spin" : ""} /> Check live status
            </button>
            <button
              type="button"
              className="ghost-button button-small"
              onClick={() => setShowEditor((open) => !open)}
            >
              <Pencil size={13} />
              {showEditor ? "Hide details" : "Edit flight"}
              {showEditor ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {/* Gmail Flight Switcher Pills */}
        {!loadingInit && flights.length > 0 && (
          <div className="refund-pill-row">
            <span className="refund-pill-label">Gmail bookings:</span>
            <div className="trip-filter-pills">
              {flights.map((flight, index) => {
                const isDisrupted = ["cancelled", "canceled", "delayed"].includes(
                  (flight.current_status || "").toLowerCase(),
                );
                const active =
                  flight.flight_number === flightNumber && flight.airline === airline;
                return (
                  <button
                    key={`${flight.flight_number}-${index}`}
                    type="button"
                    data-tab-tone={isDisrupted ? "rose" : "cyan"}
                    className={`home-route-tab ${active ? "is-active" : ""}`}
                    onClick={() => selectFlight(flight, true)}
                  >
                    {flight.airline} {flight.flight_number}
                    {flight.current_status ? ` · ${titleCase(flight.current_status)}` : ""}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Instant Status & Delay Bar */}
        <div className="refund-status-strip">
          <div className="refund-status-group">
            <span className="refund-pill-label">Flight scenario:</span>
            <div className="trip-filter-pills" role="group" aria-label="Flight disruption status">
              {(
                [
                  { id: "scheduled", label: "Scheduled", tone: "cyan" },
                  { id: "delayed", label: "Delayed", tone: "amber" },
                  { id: "cancelled", label: "Cancelled", tone: "rose" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-tab-tone={item.tone}
                  className={`home-route-tab ${currentStatus === item.id ? "is-active" : ""}`}
                  onClick={() => handleStatusQuickSwitch(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {currentStatus === "delayed" && (
            <div className="refund-status-group">
              <span className="refund-pill-label">Delay duration:</span>
              <div className="trip-filter-pills">
                {DELAY_PRESETS.map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    data-tab-tone="amber"
                    className={`home-route-tab ${Number(delayMinutes) === preset.minutes ? "is-active" : ""}`}
                    onClick={() => handleDelayPreset(preset.minutes)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Flight Details Editor */}
        {showEditor && (
          <form className="refund-editor-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="refund-airline">Airline</label>
              <input
                id="refund-airline"
                value={airline}
                onChange={(e) => setAirline(e.target.value)}
                placeholder="Air India / Akasa / IndiGo"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="refund-flight">Flight number</label>
              <input
                id="refund-flight"
                value={flightNumber}
                onChange={(e) => setFlightNumber(e.target.value)}
                placeholder="AI-504"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="refund-pnr">Booking ref (PNR)</label>
              <input
                id="refund-pnr"
                value={bookingRef}
                onChange={(e) => setBookingRef(e.target.value)}
                placeholder="ALPHA83"
              />
            </div>
            <div className="field">
              <label htmlFor="refund-date">Departure date</label>
              <input
                id="refund-date"
                type="date"
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="refund-origin">Origin</label>
              <input
                id="refund-origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="Delhi"
              />
            </div>
            <div className="field">
              <label htmlFor="refund-destination">Destination</label>
              <input
                id="refund-destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Singapore"
              />
            </div>
            <div className="field">
              <label htmlFor="refund-status">Status</label>
              <select
                id="refund-status"
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
              >
                <option value="scheduled">Scheduled</option>
                <option value="delayed">Delayed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="refund-delay">Delay (minutes)</label>
              <input
                id="refund-delay"
                type="number"
                min="0"
                max="10080"
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(e.target.value)}
              />
            </div>
            <div className="refund-editor-submit">
              <button type="submit" className="primary-button button-small" disabled={assessing}>
                {assessing ? "Assessing…" : "Update & assess"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. Eligibility & Official Airline Action Hero */}
      {assessment && (
        <section
          className={`panel refund-hero-card ${
            assessment.eligibility.eligible
              ? "is-eligible"
              : assessment.eligibility.severity === "medium"
                ? "is-advisory"
                : "is-neutral"
          }`}
        >
          <div className="refund-hero-head">
            <div className="refund-hero-copy">
              <div className="refund-hero-badges">
                <span
                  className={`status-pill nowrap-pill ${
                    assessment.eligibility.eligible
                      ? "status-success"
                      : assessment.eligibility.severity === "medium"
                        ? "status-warning"
                        : "status-neutral"
                  }`}
                >
                  {assessment.eligibility.eligible ? "Refund Eligible" : "Advisory"}
                </span>
                {assessment.eligibility.frameworks.map((fw) => (
                  <span key={fw} className="status-pill status-neutral nowrap-pill">
                    <ShieldCheck size={11} /> {fw}
                  </span>
                ))}
              </div>
              <h2 className="refund-hero-title">{assessment.eligibility.headline}</h2>
              <p className="refund-hero-summary">{assessment.eligibility.summary}</p>
            </div>
          </div>

          <div className="refund-hero-actions">
            <a
              href={assessment.guide.refund_portal_url}
              target="_blank"
              rel="noreferrer"
              className="primary-button button-small nowrap-btn"
            >
              Open Refund Portal <ExternalLink size={13} />
            </a>
            <a
              href={assessment.guide.manage_booking_url}
              target="_blank"
              rel="noreferrer"
              className="secondary-button button-small nowrap-btn"
            >
              Manage Booking <ExternalLink size={13} />
            </a>
            {assessment.claim_kit.mailto_url && (
              <a
                href={assessment.claim_kit.mailto_url}
                className="secondary-button button-small nowrap-btn"
              >
                <Mail size={13} /> Email Airline
              </a>
            )}
            <button
              type="button"
              className="secondary-button button-small nowrap-btn"
              onClick={() => void trackClaim()}
              disabled={savingClaim}
            >
              <BookmarkPlus size={13} />
              {savingClaim ? "Saving…" : "Track Claim"}
            </button>
          </div>

          {(assessment.guide.support_email || assessment.guide.support_phone) && (
            <div className="refund-support-bar">
              {assessment.guide.support_email && (
                <span>
                  <Mail size={13} /> {assessment.guide.support_email}
                </span>
              )}
              {assessment.guide.support_phone && (
                <span>
                  <Phone size={13} /> {assessment.guide.support_phone}
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2.5 ElevenLabs Claim Report Voice Summary */}
      {assessment && (
        <ElevenLabsSummaryCard
          eyebrow="ELEVENLABS · CLAIM REPORT VOICE"
          title="Spoken refund claim summary"
          subtitle="Summarizes eligibility, passenger rights, next steps, and tracked claims into voice audio."
          buttonLabel="Summarize & speak claim"
          onGenerate={() =>
            apiPost<VoiceSummaryPayload>("/voice/refund-summary", {
              airline: assessment.flight.airline,
              flight_number: assessment.flight.flight_number,
              booking_reference: assessment.flight.booking_reference || null,
              origin: assessment.flight.origin || null,
              destination: assessment.flight.destination || null,
              departure_date: assessment.flight.departure_date || null,
              status: assessment.flight.status,
              delay_minutes: assessment.flight.delay_minutes,
              eligible: assessment.eligibility.eligible,
              headline: assessment.eligibility.headline,
              frameworks: assessment.eligibility.frameworks,
              process_steps: assessment.guide.process_steps,
              tracked_claims_count: claims.length,
            })
          }
        />
      )}

      {/* 3. Two-Column Process Guide + Pre-Filled Claim Kit */}
      {assessment && (
        <div className="grid-2">
          <section className="panel refund-guide-panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">HOW TO CLAIM · {assessment.guide.airline_name.toUpperCase()}</p>
                <h2 className="panel-title">Step-by-step refund process</h2>
              </div>
              <ShieldCheck size={18} color="var(--accent-light)" />
            </div>

            <ol className="refund-timeline-steps">
              {assessment.guide.process_steps.map((step, i) => (
                <li key={i} className="refund-step-item">
                  <span className="refund-step-num">{i + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>

            <div className="refund-docs-section">
              <p className="eyebrow">DOCUMENTS TO KEEP READY</p>
              <div className="refund-docs-grid">
                {assessment.guide.required_documents.map((doc) => (
                  <span key={doc} className="refund-doc-chip">
                    <FileText size={13} /> {doc}
                  </span>
                ))}
              </div>
            </div>
          </section>

          <div className="refund-right-stack">
            <section className="panel">
              <div className="panel-title-row">
                <div>
                  <p className="eyebrow">PRE-FILLED CLAIM KIT</p>
                  <h2 className="panel-title">Ready-to-paste refund request</h2>
                </div>
                <button
                  type="button"
                  className="secondary-button button-small nowrap-btn"
                  onClick={() => void copyClaimKit()}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? "Copied" : "Copy claim"}
                </button>
              </div>

              <div className="refund-claim-box spacer-top">
                <p className="refund-claim-subject">{assessment.claim_kit.subject}</p>
                <pre className="refund-claim-body">{assessment.claim_kit.body}</pre>
              </div>
            </section>

            <section className="panel">
              <div className="panel-title-row">
                <div>
                  <p className="eyebrow">GMAIL INBOX SCANNER</p>
                  <h2 className="panel-title">Refund confirmation emails</h2>
                </div>
                <Mail size={17} color="var(--accent-light)" />
              </div>

              {assessment.gmail_refund_updates.length === 0 ? (
                <p className="muted spacer-top">
                  No refund or credit-note confirmation emails matched {assessment.flight.flight_number} in Gmail yet.
                </p>
              ) : (
                <div className="list-stack spacer-top">
                  {assessment.gmail_refund_updates.map((item, idx) => (
                    <article className="list-row" key={`${item.email_id || idx}`}>
                      <div className="list-row-main">
                        <span className="stat-icon">
                          <CheckCircle2 size={15} />
                        </span>
                        <div>
                          <p className="list-row-title">{item.subject}</p>
                          <p className="list-row-detail">{item.snippet}</p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* 4. Saved Refund Claims Tracker */}
      <section className="panel">
        <div className="panel-title-row">
          <div>
            <p className="eyebrow">CLAIM TRACKER</p>
            <h2 className="panel-title">Saved refund claims</h2>
            <p className="panel-subtitle">Track claim progress from eligible through refunded.</p>
          </div>
          <span className="status-pill status-neutral nowrap-pill">{claims.length} tracked</span>
        </div>

        {claims.length === 0 ? (
          <div className="empty-state">
            <p>No refund claims tracked yet. Click Track Claim above to save one.</p>
          </div>
        ) : (
          <div className="list-stack spacer-top">
            {claims.map((claim) => (
              <article className="list-row" key={claim.id}>
                <div className="list-row-main">
                  <span className="stat-icon">
                    <Plane size={15} />
                  </span>
                  <div>
                    <p className="list-row-title">
                      {claim.airline} {claim.flight_number}
                      {claim.booking_reference ? ` · PNR ${claim.booking_reference}` : ""}
                    </p>
                    <p className="list-row-detail">
                      {claim.origin || "Origin"} → {claim.destination || "Destination"}
                      {claim.departure_date ? ` · ${formatDate(claim.departure_date)}` : ""} ·{" "}
                      {titleCase(claim.disruption_type)}
                      {claim.delay_minutes ? ` (${claim.delay_minutes}m)` : ""}
                    </p>
                  </div>
                </div>
                <div className="header-actions">
                  <select
                    aria-label={`Claim status for ${claim.flight_number}`}
                    value={claim.claim_status}
                    disabled={updatingClaimId === claim.id}
                    onChange={(e) =>
                      void changeClaimStatus(claim.id, e.target.value as RefundClaimStatus)
                    }
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
