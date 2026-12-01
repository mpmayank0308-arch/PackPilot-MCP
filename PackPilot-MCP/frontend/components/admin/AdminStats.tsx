"use client";

import { useEffect, useState } from "react";
import { Activity, CheckCircle2, Plane, Users } from "lucide-react";
import { apiGet } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";
import type { AdminStats as AdminStatsData } from "../../types";

export default function AdminStats() {
  const [stats, setStats] = useState<AdminStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiGet<AdminStatsData>("/admin/stats")
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Admin metrics are unavailable."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const cards = [
    { label: "Total users", value: stats?.total_users, Icon: Users },
    { label: "Total trips", value: stats?.total_trips, Icon: Plane },
    { label: "Active automations", value: stats?.active_automations, Icon: Activity },
    { label: "Pending approvals", value: stats?.pending_approvals, Icon: CheckCircle2 },
  ];

  return (
    <>
      {error && <div className="notice notice-error spacer-top">{error}</div>}
      <div className="grid-4">
        {cards.map(({ label, value, Icon }) => (
          <div className="stat-card" key={label}>
            <div className="stat-label-row"><span className="stat-icon"><Icon size={16} /></span>{label}</div>
            <p className="stat-value">{loading ? "…" : value ?? "—"}</p>
            <p className="stat-note">Reported by admin stats API</p>
          </div>
        ))}
      </div>
    </>
  );
}