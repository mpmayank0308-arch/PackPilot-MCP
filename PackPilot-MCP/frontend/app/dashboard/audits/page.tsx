"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Clock3, Eye, PlaneLanding, ShieldCheck } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AuditCard from "../../../components/audits/AuditCard";
import ApprovalModal from "../../../components/audits/ApprovalModal";
import AnimatedNumber from "../../../components/ui/AnimatedNumber";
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
        setCheckError(
          `Audit completed, but the summary could not refresh: ${getErrorMessage(reason, "summary unavailable.")}`,
        );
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
          title="Audits & buffer check"
          description="Verify transit time between flight arrival and scheduled calendar events."
        />
        {error && <div className="notice notice-error spacer-top"><AlertTriangle size={16} />{error}</div>}

        {/* Visual KPI Strip */}
        <section className="grid-3">
          <div className="stat-card">
            <div className="stat-label-row"><ShieldCheck size={15} /> Audit checks</div>
            <p className="stat-value">
              {loading ? "…" : typeof summary?.total_checks === "number" ? <AnimatedNumber value={summary.total_checks} /> : "—"}
            </p>
            <p className="stat-note">Completed buffer checks</p>
          </div>
          <div className="stat-card">
            <div className="stat-label-row"><AlertTriangle size={15} /> Conflicts</div>
            <p className="stat-value">
              {loading ? "…" : typeof summary?.collisions === "number" ? <AnimatedNumber value={summary.collisions} /> : "—"}
            </p>
            <p className="stat-note">Tight arrival overlaps</p>
          </div>
          <div className="stat-card">
            <div className="stat-label-row"><Clock3 size={15} /> Pending approvals</div>
            <p className="stat-value">
              {loading ? "…" : typeof approvalCount === "number" ? <AnimatedNumber value={approvalCount} /> : "—"}
            </p>
            <p className="stat-note">Awaiting calendar approval</p>
          </div>
        </section>

        {/* Check Form + Visual Buffer Explanation */}
        <div className="grid-2 spacer-top-lg" id="audit-check">
          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">COLLISION DETECTOR</p>
                <h2 className="panel-title">Run a schedule check</h2>
                <p className="panel-subtitle">Compares arrival + transit buffer against your meeting start.</p>
              </div>
              <ShieldCheck size={18} color="var(--accent-light)" />
            </div>
            <form className="form-grid spacer-top" onSubmit={runAuditCheck}>
              <div className="field">
                <label htmlFor="audit-flight-arrival">Flight arrival</label>
                <input id="audit-flight-arrival" type="datetime-local" value={flightArrival} onChange={(e) => setFlightArrival(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="audit-event-start">Event start</label>
                <input id="audit-event-start" type="datetime-local" value={eventStart} onChange={(e) => setEventStart(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="audit-event-name">Event name</label>
                <input id="audit-event-name" value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="Team meeting" required />
              </div>
              <div className="field">
                <label htmlFor="audit-buffer">Transit buffer (min)</label>
                <input id="audit-buffer" type="number" min="0" max="1440" step="1" value={bufferMinutes} onChange={(e) => setBufferMinutes(e.target.value)} required />
              </div>
              {checkError && <div className="notice notice-error field-wide"><AlertTriangle size={15} />{checkError}</div>}
              {checkMessage && <div className="notice notice-success field-wide">{checkMessage}</div>}
              <div className="form-actions field-wide">
                <span className="muted">Creates a finding only; never alters your calendar.</span>
                <button type="submit" className="primary-button" disabled={checking}>{checking ? "Checking…" : "Run audit check"}</button>
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">HOW BUFFERING WORKS</p>
                <h2 className="panel-title">Arrival-to-event timeline</h2>
                <p className="panel-subtitle">Visual safety rule for your {bufferMinutes || 60}-minute transit buffer.</p>
              </div>
              <PlaneLanding size={18} color="var(--accent-light)" />
            </div>

            <div className="audit-timeline-visual spacer-top">
              <div className="audit-timeline-node">
                <small>STEP 01</small>
                <strong>Flight Lands</strong>
                <span>{flightArrival ? new Date(flightArrival).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Arrival time"}</span>
              </div>
              <div className="audit-timeline-buffer">
                <span>+<AnimatedNumber value={Number(bufferMinutes) || 0} suffix="m" /></span>
              </div>
              <div className="audit-timeline-node">
                <small>STEP 02</small>
                <strong>Event Starts</strong>
                <span>{eventStart ? new Date(eventStart).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Meeting time"}</span>
              </div>
            </div>

            <div className="notice spacer-top">
              <ShieldCheck size={16} />
              <span>
                If <strong>Flight Arrival + {bufferMinutes || 60} min</strong> exceeds <strong>Event Start</strong>, PackPilot flags a high-severity schedule collision for review.
              </span>
            </div>
          </section>
        </div>

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div><p className="eyebrow">FINDINGS</p><h2 className="panel-title">Audit history</h2></div>
            <span className="status-pill status-neutral">{audits.length} logged</span>
          </div>
          {loading && <p className="muted spacer-top">Loading audit findings…</p>}
          {!loading && !error && audits.length === 0 && <div className="empty-state"><p>No audit checks have been run yet.</p></div>}
          {!loading && audits.length > 0 && (
            <div className="list-stack spacer-top">
              {audits.map((audit, index) => (
                <div className="list-row" key={audit.id || index}>
                  <div className="full-width"><AuditCard finding={audit} /></div>
                  <button type="button" className="secondary-button button-small" onClick={() => setSelected(audit)}><Eye size={13} /> Review</button>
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
