import type { DashboardSummary } from "../../types";
import AnimatedNumber from "../ui/AnimatedNumber";

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function ReadinessScore({
  summary,
  loading,
}: {
  summary: DashboardSummary | null;
  loading: boolean;
}) {
  const checklist = summary?.checklist;
  const items = [
    ["Flight booking", checklist?.flight_booking],
    ["Hotel booking", checklist?.hotel_booking],
    ["Packing list", checklist?.packing_list],
    ["Weather check", checklist?.weather_check],
  ] as const;
  const complete = items.filter(([, done]) => done).length;
  const score = summary?.readiness_score ?? 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, score)) / 100);

  return (
    <section className="panel readiness-panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">TRIP PREPARATION</p>
          <h2 className="panel-title">Readiness score</h2>
        </div>
        <span className={`status-pill ${score >= 80 ? "status-success" : "status-neutral"}`}>
          {loading ? "Loading" : summary ? (score >= 80 ? "Ready" : "In progress") : "Unavailable"}
        </span>
      </div>

      <div className="readiness-ring-wrap">
        <svg viewBox="0 0 138 138" className="readiness-ring" aria-hidden="true">
          <circle cx="69" cy="69" r={RING_RADIUS} className="readiness-ring-track" />
          <circle
            cx="69"
            cy="69"
            r={RING_RADIUS}
            className="readiness-ring-value"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={loading ? RING_CIRCUMFERENCE : dashOffset}
          />
        </svg>
        <div className="readiness-ring-label">
          <strong>{loading ? "…" : <AnimatedNumber value={score} suffix="%" />}</strong>
          <span>{checklist ? `${complete}/${items.length} done` : "Status"}</span>
        </div>
      </div>

      <div className="readiness-facts">
        {items.map(([label, done]) => (
          <div key={label}>
            <span className={`integration-status-dot ${done ? "status-connected" : "status-unknown"}`} />
            <span>{label}</span>
            <strong>{done === undefined ? "Unknown" : done ? "Complete" : "Needed"}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
