"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleHelp, ClipboardCheck } from "lucide-react";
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
    { label: "Flight booking", complete: checklist?.flight_booking, href: "/dashboard", action: "Open Overview" },
    { label: "Hotel booking", complete: checklist?.hotel_booking, href: "/dashboard", action: "Open Overview" },
    { label: "Packing list", complete: checklist?.packing_list, href: "/dashboard/packing", action: "Generate list" },
    { label: "Destination weather", complete: checklist?.weather_check, href: "/dashboard/packing", action: "Check weather" },
  ];

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="TRAVEL PREPARATION"
          title="Readiness"
          description="Animated trip readiness gauge and direct links to complete missing items."
        />
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        <section className="grid-2">
          <ReadinessScore summary={summary} loading={loading} />
          <WeatherCard
            destination={summary?.trip?.destination ?? undefined}
            targetDate={summary?.trip?.flight?.departure_date || summary?.trip?.hotel?.check_in || null}
          />
        </section>
        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">ACTIONABLE CHECKLIST</p>
              <h2 className="panel-title">Requirements</h2>
              <p className="panel-subtitle">Jump straight to any missing step to raise your readiness score to 100%.</p>
            </div>
            <ClipboardCheck size={18} color="var(--accent-light)" />
          </div>
          <div className="grid-2 spacer-top">
            {requirements.map(({ label, complete, href, action }) => (
              <div className="list-row" key={label}>
                <div className="list-row-main">
                  {complete === undefined ? (
                    <CircleHelp size={17} color="var(--faint)" />
                  ) : (
                    <CheckCircle2 size={17} color={complete ? "var(--mint)" : "var(--warning)"} />
                  )}
                  <div>
                    <p className="list-row-title">{label}</p>
                    <p className="list-row-detail">
                      {loading ? "Checking…" : complete === undefined ? "Unknown" : complete ? "Verified" : "Action needed"}
                    </p>
                  </div>
                </div>
                {complete ? (
                  <span className="status-pill status-success">Complete</span>
                ) : (
                  <Link href={href} className="secondary-button button-small">
                    {action} <ArrowRight size={12} />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
