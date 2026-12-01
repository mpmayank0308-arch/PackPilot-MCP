import type { AuditCollisionDetails, AuditFinding } from "../../types";
import { AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";
import { titleCase } from "../../lib/utils";

function formatCompactTime(value?: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

export default function AuditCard({ finding }: { finding: AuditFinding }) {
  const collisionObj: AuditCollisionDetails | null =
    typeof finding.collision === "object" && finding.collision !== null ? finding.collision : null;
  const collision =
    typeof finding.collision === "boolean"
      ? finding.collision
      : Boolean(collisionObj?.has_collision ?? finding.requires_review);
  const description =
    finding.finding?.description ||
    finding.message ||
    finding.description ||
    (collision
      ? "Arrival + transit buffer overlaps this scheduled event."
      : "Arrival + transit buffer clears this scheduled event.");
  const severity = finding.severity || finding.finding?.severity;
  const arrivalText = formatCompactTime(collisionObj?.flight_arrival);
  const eventText = formatCompactTime(collisionObj?.event_start);

  return (
    <article className="audit-card-body">
      <div className="list-row-main">
        <span className={`conflict-icon ${collision ? "severity-conflict" : "severity-clear"}`}>
          {collision ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
        </span>
        <div>
          <div className="audit-card-heading">
            <p className="list-row-title">{finding.event_name || "Schedule audit"}</p>
            <span className={`status-pill ${collision ? "status-danger" : "status-success"}`}>
              {severity ? titleCase(severity) : collision ? "Collision" : "Clear"}
            </span>
            {typeof collisionObj?.buffer_minutes === "number" && (
              <span className="status-pill status-neutral">
                <Clock3 size={11} /> +{collisionObj.buffer_minutes}m buffer
              </span>
            )}
            {finding.requires_review && <span className="status-pill status-warning">Review</span>}
          </div>
          <p className="list-row-detail">{description}</p>
          {arrivalText && eventText && (
            <p className="audit-card-window">
              Arrival {arrivalText} → Event {eventText}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
