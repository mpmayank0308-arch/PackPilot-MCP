"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Database, RefreshCw, ShieldCheck, Workflow } from "lucide-react";
import DashboardLayout from "../layout/DashboardLayout";
import PageHeader from "./PageHeader";
import { apiGet } from "../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../lib/utils";
import type { AuditFinding, AuditSummary } from "../../types";

interface AuditListResponse {
  audits?: AuditFinding[];
}

interface ApprovalResponse {
  approvals?: unknown[];
}

interface EmailResponse {
  count?: number;
}

interface CalendarResponse {
  status?: string;
}

type AuditFilter = "all" | "conflicts" | "clear";

export default function ArchitectureView() {
  const [audits, setAudits] = useState<AuditFinding[]>([]);
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [emailCount, setEmailCount] = useState<number | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);
  const [approvalCount, setApprovalCount] = useState<number | null>(null);
  const [filter, setFilter] = useState<AuditFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadArchitectureData = useCallback(async () => {
    setLoading(true);
    setError("");
    const results = await Promise.allSettled([
      apiGet<AuditListResponse>("/audits/"),
      apiGet<AuditSummary>("/audits/summary"),
      apiGet<EmailResponse>("/email/extracted"),
      apiGet<CalendarResponse>("/calendar/status"),
      apiGet<ApprovalResponse>("/approvals/"),
    ]);

    const [auditList, auditSummary, emailResponse, calendarResponse, approvals] = results;
    const failures: string[] = [];

    if (auditList.status === "fulfilled") {
      setAudits(Array.isArray(auditList.value.audits) ? auditList.value.audits : []);
    } else failures.push(getErrorMessage(auditList.reason, "Audit entries unavailable."));

    if (auditSummary.status === "fulfilled") setSummary(auditSummary.value);
    else failures.push(getErrorMessage(auditSummary.reason, "Audit summary unavailable."));

    if (emailResponse.status === "fulfilled") {
      setEmailCount(typeof emailResponse.value.count === "number" ? emailResponse.value.count : null);
    } else setEmailCount(null);

    if (calendarResponse.status === "fulfilled") setCalendarStatus(calendarResponse.value.status ?? "unknown");
    else setCalendarStatus(null);

    if (approvals.status === "fulfilled") {
      setApprovalCount(Array.isArray(approvals.value.approvals) ? approvals.value.approvals.length : null);
    } else setApprovalCount(null);

    setError(failures.join(" "));
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadArchitectureData();
  }, [loadArchitectureData]);

  const visibleAudits = useMemo(() => audits.filter((audit) => {
    const collision = typeof audit.collision === "boolean"
      ? audit.collision
      : audit.collision?.has_collision;
    if (filter === "conflicts") return collision === true || audit.requires_review === true;
    if (filter === "clear") return collision === false && audit.requires_review !== true;
    return true;
  }), [audits, filter]);

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="SYSTEM MAP · LIVE API CAPABILITIES"
          title="MCP permissions & architecture"
          description="A transparent map of the endpoints and controls currently available to this frontend."
          action={
            <button className="secondary-button button-small" onClick={() => void loadArchitectureData()} disabled={loading}>
              <RefreshCw size={13} className={loading ? "spin" : ""} /> Refresh API status
            </button>
          }
        />
        {error && <div className="notice notice-error spacer-top">{error}</div>}

        <section className="architecture-pipeline panel" aria-labelledby="pipeline-title">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">CURRENT APPLICATION FLOW</p>
              <h2 className="panel-title" id="pipeline-title">Four-stage data pipeline</h2>
            </div>
            <span className="status-pill status-neutral">Conceptual view · not a FastMCP health check</span>
          </div>
          <div className="pipeline-grid spacer-top">
            <article className="pipeline-block">
              <span className="pipeline-index">01 · INPUT</span>
              <Database size={19} />
              <h3>Connected data endpoints</h3>
              <ul>
                <li>Email: {emailCount === null ? "status unavailable" : `${emailCount} extracted record(s)`}</li>
                <li>Calendar: {calendarStatus ? titleCase(calendarStatus) : "status unavailable"}</li>
                <li>Weather: forecast endpoint, destination required</li>
                <li>Tasks / Keep: no integration endpoint</li>
              </ul>
            </article>
            <ArrowRight className="pipeline-arrow" size={18} aria-hidden="true" />
            <article className="pipeline-block">
              <span className="pipeline-index">02 · REASONING</span>
              <Workflow size={19} />
              <h3>Summary & collision checks</h3>
              <ul>
                <li>Dashboard summary: existing endpoint</li>
                <li>Audit checks: {summary?.total_checks ?? "—"}</li>
                <li>Reported conflicts: {summary?.collisions ?? "—"}</li>
                <li>Cross-source trip grouping: limited API summary</li>
              </ul>
            </article>
            <ArrowRight className="pipeline-arrow" size={18} aria-hidden="true" />
            <article className="pipeline-block">
              <span className="pipeline-index">03 · APPROVAL GATE</span>
              <ShieldCheck size={19} />
              <h3>User-reviewed requests</h3>
              <ul>
                <li>Approval records: {approvalCount ?? "unavailable"}</li>
                <li>Calendar requests are persisted per user</li>
                <li>Event creation requires an explicit approval action</li>
                <li>Approval execution uses the authenticated owner session</li>
              </ul>
            </article>
            <ArrowRight className="pipeline-arrow" size={18} aria-hidden="true" />
            <article className="pipeline-block">
              <span className="pipeline-index">04 · OUTPUT</span>
              <Activity size={19} />
              <h3>Audit & briefing output</h3>
              <ul>
                <li>Audit findings are available from the API</li>
                <li>Audit storage is in-memory, not immutable</li>
                <li>Voice API returns a script, not audio</li>
                <li>Browser speech is the playback fallback</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">ACCESS MATRIX</p>
              <h2 className="panel-title">Current frontend API permissions</h2>
              <p className="panel-subtitle">These describe implemented requests, not provider OAuth scopes.</p>
            </div>
          </div>
          <div className="table-wrap spacer-top">
            <table className="data-table permission-table">
              <thead><tr><th>Integration</th><th>Current operation</th><th>Access behavior</th><th>Current limitation</th></tr></thead>
              <tbody>
                <tr><td>Email</td><td><code>GET /email/extracted</code></td><td><span className="status-pill status-success">Read</span></td><td>Inbox scan is not exposed; demo data is separate.</td></tr>
                <tr><td>Weather</td><td><code>GET /weather/</code></td><td><span className="status-pill status-success">Read</span></td><td>Destination forecast fields only.</td></tr>
                <tr><td>Calendar</td><td><code>GET /calendar/events</code><br /><code>POST /calendar/events</code><br /><code>POST /approvals/{'{approval_id}'}/approve</code></td><td><span className="status-pill status-warning">OAuth + explicit approval</span></td><td>Google writes occur only after the owner approves a persisted request.</td></tr>
                <tr><td>Tasks / Keep</td><td>No Tasks / Keep route</td><td><span className="status-pill status-neutral">Unavailable</span></td><td>Packing list generation does not sync remote tasks.</td></tr>
                <tr><td>Audits</td><td><code>GET /audits/</code><br /><code>POST /audits/check</code></td><td><span className="status-pill status-neutral">User initiated</span></td><td>Findings are temporary in-memory records.</td></tr>
                <tr><td>Voice</td><td><code>POST /voice/briefing</code></td><td><span className="status-pill status-neutral">Script only</span></td><td>No ElevenLabs audio generation endpoint is connected.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel spacer-top-lg" id="audit-log">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">BACKEND AUDIT RECORDS</p>
              <h2 className="panel-title">Audit log</h2>
              <p className="panel-subtitle">Only entries returned by <code>GET /audits/</code> are shown; no example entries are added.</p>
            </div>
            <label className="audit-filter">
              <span className="sr-only">Filter audit entries</span>
              <select value={filter} onChange={(event) => setFilter(event.target.value as AuditFilter)}>
                <option value="all">All checks</option>
                <option value="conflicts">Conflicts</option>
                <option value="clear">Clear checks</option>
              </select>
            </label>
          </div>
          <div className="audit-log-meta">
            <span>{loading ? "Refreshing…" : `${visibleAudits.length} of ${audits.length} returned checks`}</span>
            <span>Token cost: not returned by API</span>
            <span>Immutable storage: not guaranteed</span>
          </div>
          {loading && <p className="muted spacer-top">Loading audit records…</p>}
          {!loading && visibleAudits.length === 0 && (
            <div className="empty-state"><p>No matching audit records were returned.</p></div>
          )}
          {!loading && visibleAudits.length > 0 && (
            <div className="audit-log-list">
              {visibleAudits.map((audit, index) => {
                const collision = typeof audit.collision === "boolean"
                  ? audit.collision
                  : audit.collision?.has_collision;
                const description = audit.finding?.description || audit.message || audit.description || "No details returned.";
                return (
                  <article className="audit-log-entry" key={audit.id || `${audit.created_at}-${index}`}>
                    <span className={`audit-log-marker ${collision ? "is-conflict" : ""}`} />
                    <div className="audit-log-content">
                      <div className="audit-log-title">
                        <strong>{audit.event_name || "Schedule audit"}</strong>
                        <span className={`status-pill ${collision ? "status-danger" : "status-neutral"}`}>
                          {titleCase(audit.status || (collision ? "conflict" : "completed"))}
                        </span>
                      </div>
                      <p>{description}</p>
                      <div className="audit-log-meta">
                        <span>{audit.created_at ? formatDate(audit.created_at) : "Timestamp not returned"}</span>
                        <span>{audit.requires_review ? "Review required" : "No review flag returned"}</span>
                        <span>Integration / permission: not returned</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
