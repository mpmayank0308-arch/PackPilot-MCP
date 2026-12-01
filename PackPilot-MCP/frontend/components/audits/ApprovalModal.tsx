"use client";

import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Clock3, PlaneLanding, ShieldCheck, X } from "lucide-react";
import type { AuditCollisionDetails, AuditFinding } from "../../types";
import { titleCase } from "../../lib/utils";

function formatDateTime(value?: string): string {
  if (!value) return "Not provided";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

export default function ApprovalModal({
  open,
  onClose,
  finding,
}: {
  open: boolean;
  onClose: () => void;
  finding?: AuditFinding | null;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const collisionObj: AuditCollisionDetails | null =
    typeof finding?.collision === "object" && finding.collision !== null
      ? finding.collision
      : null;
  const hasCollision =
    typeof finding?.collision === "boolean"
      ? finding.collision
      : Boolean(collisionObj?.has_collision ?? finding?.requires_review);
  const severity = finding?.severity || finding?.finding?.severity;
  const description =
    finding?.finding?.description ||
    finding?.message ||
    finding?.description ||
    (hasCollision
      ? "Flight arrival plus the configured transit buffer overlaps this scheduled event."
      : "Flight arrival plus the transit buffer clears this scheduled event.");

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal-card modal-card-review"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-review-title"
      >
        <div className="modal-review-header">
          <div className="list-row-main">
            <span className={`conflict-icon ${hasCollision ? "severity-conflict" : "severity-clear"}`}>
              {hasCollision ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            </span>
            <div>
              <p className="eyebrow">AUDIT REVIEW</p>
              <h2 id="audit-review-title">{finding?.event_name || "Schedule audit finding"}</h2>
            </div>
          </div>
          <button className="ghost-button button-small" aria-label="Close review" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-review-badges spacer-top">
          <span className={`status-pill ${hasCollision ? "status-danger" : "status-success"}`}>
            {hasCollision ? "Schedule collision" : "Buffer clear"}
          </span>
          {severity && (
            <span className={`status-pill ${hasCollision ? "status-warning" : "status-neutral"}`}>
              {titleCase(severity)} severity
            </span>
          )}
          {typeof finding?.check_score === "number" && (
            <span className="status-pill status-neutral">Score {finding.check_score}%</span>
          )}
        </div>

        <p className="modal-review-summary spacer-top">{description}</p>

        {collisionObj && (
          <div className="audit-timeline-visual spacer-top">
            <div className="audit-timeline-node">
              <small><PlaneLanding size={11} /> FLIGHT ARRIVAL</small>
              <strong>{formatDateTime(collisionObj.flight_arrival)}</strong>
              <span>Buffer ends {formatDateTime(collisionObj.buffer_end)}</span>
            </div>
            <div className="audit-timeline-buffer">
              <span>+{collisionObj.buffer_minutes ?? 60}m</span>
            </div>
            <div className="audit-timeline-node">
              <small><Clock3 size={11} /> EVENT START</small>
              <strong>{formatDateTime(collisionObj.event_start)}</strong>
              <span>{hasCollision ? "Overlaps buffer" : "Safe margin"}</span>
            </div>
          </div>
        )}

        <div className="modal-review-meta spacer-top">
          <div>
            <small>Status</small>
            <strong>{titleCase(finding?.finding?.status || finding?.status || "completed")}</strong>
          </div>
          <div>
            <small>Checked at</small>
            <strong>{formatDateTime(finding?.created_at)}</strong>
          </div>
        </div>

        <div className="notice spacer-top">
          <ShieldCheck size={16} />
          <span>
            {hasCollision
              ? "Review only: adjust or reschedule this meeting in Google Calendar to restore your transit buffer."
              : "No conflict detected. Your calendar remains unchanged."}
          </span>
        </div>

        <div className="form-actions spacer-top">
          <span className="muted">ID {finding?.id ? finding.id.slice(0, 8) : "—"}</span>
          <button type="button" className="primary-button button-small" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
