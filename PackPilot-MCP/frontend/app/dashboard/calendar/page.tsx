"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CalendarDays, CircleHelp, ShieldAlert } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import CalendarContext from "../../../components/dashboard/CalendarContext";
import { apiGet, apiPost } from "../../../lib/api";
import { formatDate, getErrorMessage } from "../../../lib/utils";

interface CalendarApproval {
  id: string;
  title: string;
  description: string;
  start_time: string;
  end_time: string;
  status: "pending" | "processing" | string;
}

interface ApprovalsResponse {
  approvals?: CalendarApproval[];
}

interface CalendarEventResponse {
  message?: string;
  status?: string;
  approval_id?: string;
}

interface ApprovalActionResponse {
  status?: string;
}

export default function CalendarPage() {
  const [approvals, setApprovals] = useState<CalendarApproval[] | null>(null);
  const [approvalError, setApprovalError] = useState("");
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
  const [connectionNotice, setConnectionNotice] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [requestPending, setRequestPending] = useState(false);
  const [error, setError] = useState("");

  const loadApprovals = useCallback(async () => {
    setApprovalError("");
    try {
      const response = await apiGet<ApprovalsResponse>("/approvals/");
      setApprovals(Array.isArray(response.approvals) ? response.approvals : []);
    } catch (reason: unknown) {
      setApprovals(null);
      setApprovalError(getErrorMessage(reason, "Approval status is unavailable."));
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
    const callbackResult = new URLSearchParams(window.location.search).get("calendar");
    if (callbackResult === "connected") {
      setConnectionNotice("Google Calendar connected.");
    } else if (callbackResult === "denied") {
      setConnectionNotice("Google Calendar access was not granted.");
    } else if (callbackResult === "error") {
      setConnectionNotice("Google Calendar authorization failed. Check your OAuth configuration and try again.");
    }
    if (callbackResult) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [loadApprovals]);

  async function requestCalendarEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setRequestPending(false);
    try {
      const response = await apiPost<CalendarEventResponse>("/calendar/events", {
        title,
        description,
        start_time: new Date(startTime).toISOString(),
        end_time: new Date(endTime).toISOString(),
      });
      if (response.status !== "pending_approval" || !response.approval_id) {
        setError("The calendar API did not return a pending approval record.");
        return;
      }
      setRequestPending(true);
      await loadApprovals();
      setTitle("");
      setDescription("");
      setStartTime("");
      setEndTime("");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The calendar request could not be submitted."));
    } finally {
      setSubmitting(false);
    }
  }

  async function approveCalendarEvent(approvalId: string) {
    setApprovingId(approvalId);
    setApprovalError("");
    try {
      const response = await apiPost<ApprovalActionResponse>(
        `/approvals/${approvalId}/approve`,
        {},
      );
      if (response.status !== "created") {
        setApprovalError("The API did not confirm that the calendar event was created.");
        return;
      }
      await loadApprovals();
      setCalendarRefreshKey((key) => key + 1);
    } catch (reason: unknown) {
      setApprovalError(getErrorMessage(reason, "The calendar event could not be approved."));
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="MCP SOURCE · GOOGLE CALENDAR"
          title="Calendar & schedule"
          description="Connect your Google Calendar, review upcoming events, and approve each requested event before it is created."
        />
        {connectionNotice && <div className="notice spacer-top">{connectionNotice}</div>}
        <CalendarContext refreshKey={calendarRefreshKey} />

        <div className="grid-2 spacer-top-lg">
          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">APPROVAL WORKFLOW</p>
                <h2 className="panel-title">Pending approvals</h2>
                <p className="panel-subtitle">Only an authenticated owner can approve their own event request.</p>
              </div>
              <span className="status-pill status-neutral">
                {approvalError || approvals === null
                  ? "Unavailable"
                  : `${approvals.length} pending`}
              </span>
            </div>
            {approvalError && <p className="error-text spacer-top">{approvalError}</p>}
            {!approvalError && approvals?.length === 0 && (
              <div className="empty-state"><p>No calendar approvals are pending.</p></div>
            )}
            {!approvalError && approvals && approvals.length > 0 && (
              <div className="list-stack spacer-top">
                {approvals.map((approval) => {
                  const isApproving = approvingId === approval.id;
                  return (
                    <article className="list-row" key={approval.id}>
                      <div className="list-row-main">
                        <span className="stat-icon"><CalendarDays size={14} /></span>
                        <div>
                          <p className="list-row-title">{approval.title}</p>
                          <p className="list-row-detail">
                            {formatDate(approval.start_time)}{formatTime(approval.start_time) ? `, ${formatTime(approval.start_time)}` : ""}
                            {formatTime(approval.end_time) ? ` – ${formatTime(approval.end_time)}` : ""}
                            {approval.description ? ` · ${approval.description}` : ""}
                          </p>
                        </div>
                      </div>
                      <button
                        className="primary-button button-small"
                        onClick={() => void approveCalendarEvent(approval.id)}
                        disabled={approvingId !== null}
                      >
                        {isApproving ? "Creating…" : approval.status === "processing" ? "Retry approval" : "Approve & create"}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">REQUEST AN EVENT</p>
                <h2 className="panel-title">Add a calendar event</h2>
                <p className="panel-subtitle">Submitting only creates a pending approval; Google Calendar is unchanged until you approve it.</p>
              </div>
              <CalendarDays size={18} color="var(--accent-light)" />
            </div>
            <form className="form-grid spacer-top" onSubmit={requestCalendarEvent}>
              <div className="field field-wide">
                <label htmlFor="event-title">Event title</label>
                <input id="event-title" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} />
              </div>
              <div className="field field-wide">
                <label htmlFor="event-description">Description</label>
                <textarea id="event-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} />
              </div>
              <div className="field">
                <label htmlFor="event-start">Start time</label>
                <input id="event-start" type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="event-end">End time</label>
                <input id="event-end" type="datetime-local" min={startTime} value={endTime} onChange={(event) => setEndTime(event.target.value)} required />
              </div>
              {error && <div className="notice notice-error field-wide"><ShieldAlert size={15} />{error}</div>}
              {requestPending && <div className="notice field-wide"><CircleHelp size={15} />The event request is pending. Review it and approve it to create the Google Calendar event.</div>}
              <div className="form-actions field-wide">
                <span className="muted">No event is created without your approval.</span>
                <button type="submit" className="primary-button" disabled={submitting}>{submitting ? "Submitting…" : "Submit for approval"}</button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}
