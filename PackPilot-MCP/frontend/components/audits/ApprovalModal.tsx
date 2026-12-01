"use client";

import { AlertTriangle, X } from "lucide-react";
import type { AuditFinding } from "../../types";

export default function ApprovalModal({
  open,
  onClose,
  finding,
}: {
  open: boolean;
  onClose: () => void;
  finding?: AuditFinding | null;
}) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="audit-review-title">
        <div className="panel-title-row">
          <p className="eyebrow">READ-ONLY REVIEW</p>
          <button className="ghost-button button-small" aria-label="Close review" onClick={onClose}><X size={15} /></button>
        </div>
        <h2 id="audit-review-title">{finding?.event_name || "Review audit finding"}</h2>
        {finding?.severity && <span className="status-pill status-danger">{finding.severity}</span>}
        <p className="muted spacer-top">
          {finding?.finding?.description || finding?.message || finding?.description || "No additional finding details were returned."}
        </p>
        <div className="notice spacer-top"><AlertTriangle size={16} />Approval execution is not configured in the current API. This screen does not approve or change calendar data.</div>
        <div className="form-actions spacer-top"><span className="muted">Status: {finding?.status || "not provided"}</span><button className="secondary-button" onClick={onClose}>Close review</button></div>
      </section>
    </div>
  );
}
