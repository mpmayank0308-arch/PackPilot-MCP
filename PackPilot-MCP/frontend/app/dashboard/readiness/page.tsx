"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleHelp, ClipboardCheck } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import ReadinessScore from "../../../components/dashboard/ReadinessScore";
import WeatherCard from "../../../components/dashboard/WeatherCard";
import { apiGet } from "../../../lib/api";
import { getErrorMessage } from "../../../lib/utils";
import type { DashboardSummary } from "../../../types";

export default function ReadinessPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiGet<DashboardSummary>("/dashboard/summary")
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Readiness data is unavailable."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const checklist = summary?.checklist;
  const requirements = [
    ["Flight booking", checklist?.flight_booking],
    ["Hotel booking", checklist?.hotel_booking],
    ["Packing list", checklist?.packing_list],
    ["Destination weather", checklist?.weather_check],
  ] as const;

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="TRAVEL PREPARATION" title="Readiness" description="Understand what is complete and what still needs attention before you travel." />
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        <section className="grid-2">
          <ReadinessScore summary={summary} loading={loading} />
          <WeatherCard destination={summary?.trip?.destination ?? undefined} />
        </section>
        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div><p className="eyebrow">PREPARATION CHECKLIST</p><h2 className="panel-title">Requirements</h2><p className="panel-subtitle">Each item is based on the dashboard checklist response.</p></div>
            <ClipboardCheck size={18} color="var(--accent-light)" />
          </div>
          <div className="list-stack spacer-top">
            {requirements.map(([label, complete]) => (
              <div className="list-row" key={label}>
                <div className="list-row-main">
                  {complete === undefined ? <CircleHelp size={17} color="var(--faint)" /> : <CheckCircle2 size={17} color={complete ? "var(--mint)" : "var(--warning)"} />}
                  <p className="list-row-title">{label}</p>
                </div>
                <span className={`status-pill ${complete ? "status-success" : "status-neutral"}`}>
                  {loading ? "Loading" : complete === undefined ? "Unknown" : complete ? "Complete" : "Needed"}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}