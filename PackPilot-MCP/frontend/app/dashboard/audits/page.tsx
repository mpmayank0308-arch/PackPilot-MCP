"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Eye, ShieldCheck } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AuditCard from "../../../components/audits/AuditCard";
import ApprovalModal from "../../../components/audits/ApprovalModal";
import { apiGet, apiPost } from "../../../lib/api";
import { getErrorMessage } from "../../../lib/utils";
import type { AuditFinding, AuditSummary } from "../../../types";

interface AuditResponse {
  audits?: AuditFinding[];
}

interface ApprovalsResponse {
  approvals?: unknown[];
}

interface AuditCheckResponse {
  message?: string;
  status?: string;
  audit?: AuditFinding;
}

export default function AuditsPage() {
  const [audits, setAudits] = useState<AuditFinding[]>([]);
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [approvalCount, setApprovalCount] = useState<number | null>(null);
  const [selected, setSelected] = useState<AuditFinding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkError, setCheckError] = useState("");
  const [checkMessage, setCheckMessage] = useState("");
  const [flightArrival, setFlightArrival] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventName, setEventName] = useState("");
  const [bufferMinutes, setBufferMinutes] = useState("60");
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiGet<AuditResponse>("/audits/"),
      apiGet<AuditSummary>("/audits/summary"),
      apiGet<ApprovalsResponse>("/approvals/"),
    ])
      .then(([auditResponse, auditSummary, approvals]) => {
        if (!active) return;
        setAudits(Array.isArray(auditResponse.audits) ? auditResponse.audits : []);
        setSummary(auditSummary);
        setApprovalCount(Array.isArray(approvals.approvals) ? approvals.approvals.length : null);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Audit data is unavailable."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function runAuditCheck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecking(true);
    setCheckError("");
    setCheckMessage("");
    try {
      const response = await apiPost<AuditCheckResponse>("/audits/check", {
        flight_arrival: new Date(flightArrival).toISOString(),
        event_start: new Date(eventStart).toISOString(),
        event_name: eventName,
        buffer_minutes: Number(bufferMinutes),
      });
      if (response.status !== "success" || !response.audit) {
        throw new Error("The audit API did not confirm a completed check.");
      }
      const completedAudit = response.audit;
      setAudits((current) => [
        completedAudit,
        ...current.filter((audit) => audit.id !== completedAudit.id),
      ]);
      setCheckMessage(response.message || "Audit check completed by the API.");
      try {
        setSummary(await apiGet<AuditSummary>("/audits/summary"));
      } catch (reason: unknown) {
        setCheckError(`Audit completed, but the summary could not refresh: ${getErrorMessage(reason, "summary unavailable.")}`);
      }
    } catch (reason: unknown) {
      setCheckError(getErrorMessage(reason, "Audit check could not be completed."));
    } finally {
      setChecking(false);
    }
  }

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="SCHEDULE SAFETY"
          title="Audits & conflicts"
          description="Review schedule findings and pending approvals returned by PackPilot services."
        />
        {error && <div className="notice notice-error spacer-top"><AlertTriangle size={16} />{error}</div>}
        <section className="panel spacer-top-lg" id="audit-check">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">USER-INITIATED CHECK</p>
              <h2 className="panel-title">Check a flight and calendar time</h2>
              <p className="panel-subtitle">Uses the existing collision-check endpoint. No times are prefilled or inferred.</p>
            </div>
            <ShieldCheck size={18} color="var(--accent-light)" />
          </div>
          <form className="form-grid spacer-top" onSubmit={runAuditCheck}>
            <div className="field">
              <label htmlFor="audit-flight-arrival">Flight arrival</label>
              <input id="audit-flight-arrival" type="datetime-local" value={flightArrival} onChange={(event) => setFlightArrival(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="audit-event-start">Event start</label>
              <input id="audit-event-start" type="datetime-local" value={eventStart} onChange={(event) => setEventStart(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="audit-event-name">Event name</label>
              <input id="audit-event-name" value={eventName} onChange={(event) => setEventName(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="audit-buffer">Travel buffer (minutes)</label>
              <input id="audit-buffer" type="number" min="0" max="1440" step="1" value={bufferMinutes} onChange={(event) => setBufferMinutes(event.target.value)} required />
            </div>
            {checkError && <div className="notice notice-error field-wide"><AlertTriangle size={15} />{checkError}</div>}
            {checkMessage && <div className="notice notice-success field-wide">{checkMessage}</div>}
            <div className="form-actions field-wide">
              <span className="muted">This creates an audit record only; it does not reschedule an event.</span>
              <button type="submit" className="primary-button" disabled={checking}>{checking ? "Checking…" : "Run audit check"}</button>
            </div>
          </form>
        </section>
        <section className="grid-3">
          <div className="stat-card"><p className="muted">Audit checks</p><p className="stat-value">{loading ? "…" : summary?.total_checks ?? "—"}</p><p className="stat-note">Completed checks</p></div>
          <div className="stat-card"><p className="muted">Conflicts</p><p className="stat-value">{loading ? "…" : summary?.collisions ?? "—"}</p><p className="stat-note">Checks requiring review</p></div>
          <div className="stat-card"><p className="muted">Pending approvals</p><p className="stat-value">{loading ? "…" : approvalCount ?? "—"}</p><p className="stat-note">Approval records from the API</p></div>
        </section>

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div><p className="eyebrow">FINDINGS</p><h2 className="panel-title">Audit history</h2><p className="panel-subtitle">Severity and status reflect the audit API response.</p></div>
            <ShieldCheck size={18} color="var(--accent-light)" />
          </div>
          {loading && <p className="muted spacer-top">Loading audit findings…</p>}
          {!loading && !error && audits.length === 0 && <div className="empty-state"><p>No audit findings have been reported.</p></div>}
          {!loading && audits.length > 0 && (
            <div className="list-stack spacer-top">
              {audits.map((audit, index) => (
                <div className="list-row" key={audit.id || index}>
                  <div className="full-width"><AuditCard finding={audit} /></div>
                  <button className="secondary-button button-small" onClick={() => setSelected(audit)}><Eye size={13} /> Review</button>
                </div>
              ))}
            </div>
          )}
        </section>
        <ApprovalModal open={selected !== null} onClose={() => setSelected(null)} finding={selected} />
      </div>
    </DashboardLayout>
  );
}