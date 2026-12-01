"use client";

import { useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { apiGet } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";

interface ActivityResponse {
  activities?: unknown[];
}

export default function ActivityLog() {
  const [activities, setActivities] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadActivity() {
    setLoading(true);
    setError("");
    try {
      const response = await apiGet<ActivityResponse>("/admin/activity");
      if (!Array.isArray(response.activities)) {
        setError("The activity API response did not include an activities list.");
        setActivities([]);
      } else {
        setActivities(response.activities);
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Activity data is unavailable."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadActivity();
  }, []);

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div><p className="eyebrow">ADMINISTRATION</p><h2 className="panel-title">Activity log</h2><p className="panel-subtitle">Raw records are shown because the API does not define an activity schema.</p></div>
        <button className="secondary-button button-small" onClick={() => void loadActivity()} disabled={loading}><RefreshCw size={13} /> Refresh</button>
      </div>
      {loading && <p className="muted spacer-top">Loading activity records…</p>}
      {error && <div className="notice notice-error spacer-top">{error}</div>}
      {!loading && !error && activities.length === 0 && <div className="empty-state"><div><div className="empty-state-icon"><Activity size={18} /></div><p>No activity records were returned by the admin API.</p></div></div>}
      {!loading && activities.length > 0 && (
        <div className="list-stack spacer-top">
          {activities.map((activity, index) => (
            <article className="list-row" key={index}>
              <div className="list-row-main"><span className="stat-icon"><Activity size={15} /></span><div><p className="list-row-title">Activity record {index + 1}</p><pre className="json-response spacer-top">{JSON.stringify(activity, null, 2) ?? "No record details provided."}</pre></div></div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}