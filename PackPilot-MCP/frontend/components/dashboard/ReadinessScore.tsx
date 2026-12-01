import type { DashboardSummary } from "../../types";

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
  const score = summary?.readiness_score;

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">TRIP PREPARATION</p>
          <h2 className="panel-title">Readiness</h2>
        </div>
        <span className={`status-pill ${score != null && score >= 80 ? "status-success" : "status-neutral"}`}>
          {loading ? "Loading" : score == null ? "Unavailable" : score >= 80 ? "On track" : "In progress"}
        </span>
      </div>
      <div className="list-row spacer-top">
        <div>
          <p className="list-row-title">Checklist items complete</p>
          <p className="list-row-detail">Progress reported by the dashboard API</p>
        </div>
        <strong>{loading ? "…" : checklist ? `${complete}/${items.length}` : "—"}</strong>
      </div>
      <div className="list-stack spacer-top">
        {items.map(([label, done]) => (
          <div className="list-row" key={label}>
            <div className="list-row-main">
              <span className={`status-pill ${done ? "status-success" : "status-neutral"}`}>
                {done === undefined ? "Unknown" : done ? "Complete" : "Needed"}
              </span>
              <p className="list-row-title">{label}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
