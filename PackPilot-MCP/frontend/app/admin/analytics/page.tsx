"use client";

import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AdminSectionNav from "../../../components/admin/AdminSectionNav";
import AdminStats from "../../../components/admin/AdminStats";
import { apiGet } from "../../../lib/api";
import { getErrorMessage } from "../../../lib/utils";
import type { AuditSummary } from "../../../types";

export default function AdminAnalyticsPage() {
  const [audits, setAudits] = useState<AuditSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiGet<AuditSummary>("/audits/summary")
      .then((data) => {
        if (active) setAudits(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Audit analytics are unavailable."));
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="ADMINISTRATION" title="Analytics" description="Operational totals from the existing admin and audit endpoints." />
        <AdminSectionNav active="/admin/analytics" />
        <AdminStats />
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        <section className="panel spacer-top-lg">
          <div className="panel-title-row"><div><p className="eyebrow">AUDIT PERFORMANCE</p><h2 className="panel-title">Schedule check summary</h2></div><BarChart3 size={18} color="var(--accent-light)" /></div>
          <div className="grid-3 spacer-top">
            <div className="list-row"><div><p className="list-row-detail">Total checks</p><p className="stat-value">{audits?.total_checks ?? "—"}</p></div></div>
            <div className="list-row"><div><p className="list-row-detail">Conflicts</p><p className="stat-value">{audits?.collisions ?? "—"}</p></div></div>
            <div className="list-row"><div><p className="list-row-detail">Audit score</p><p className="stat-value">{audits?.audit_score == null ? "—" : `${audits.audit_score}%`}</p></div></div>
          </div>
          <p className="muted spacer-top">{audits?.score_message || "Metrics will appear when audit data is available."}</p>
        </section>
      </div>
    </DashboardLayout>
  );
}