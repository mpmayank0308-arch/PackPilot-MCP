import type { AuditFinding } from "../../types";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { titleCase } from "../../lib/utils";

export default function AuditCard({ finding }: { finding: AuditFinding }) {
  const collision =
    typeof finding.collision === "boolean"
      ? finding.collision
      : finding.collision?.has_collision;
  const description =
    finding.message ||
    finding.description ||
    finding.finding?.description ||
    "The API returned this audit without additional description.";
  const severity = finding.severity || finding.finding?.severity;

  return (
    <article className="list-row">
      <div className="list-row-main">
        <span className={`stat-icon ${collision ? "status-danger" : "status-success"}`}>
          {collision ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
        </span>
        <div>
          <div className="list-row-main">
            <p className="list-row-title">{finding.event_name || "Schedule audit"}</p>
            <span className={`status-pill ${collision ? "status-danger" : "status-neutral"}`}>
              {severity ? titleCase(severity) : titleCase(finding.status || (collision ? "conflict" : "completed"))}
            </span>
            {finding.requires_review && <span className="status-pill">Review required</span>}
          </div>
          <p className="list-row-detail">{description}</p>
        </div>
      </div>
    </article>
  );
}
