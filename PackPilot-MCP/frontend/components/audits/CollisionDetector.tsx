"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { apiGet } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";
import type { AuditFinding } from "../../types";
import AuditCard from "./AuditCard";

interface AuditsResponse {
  audits?: AuditFinding[];
}

export default function CollisionDetector({ compact = false }: { compact?: boolean }) {
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadAudits() {
    setLoading(true);
    setError("");

    try {
      const response = await apiGet<AuditsResponse>("/audits/");
      setFindings(Array.isArray(response.audits) ? response.audits : []);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Unable to retrieve audit findings."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAudits();
  }, []);

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">SCHEDULE MONITOR</p>
          <h2 className="panel-title">Audit findings</h2>
          <p className="panel-subtitle">Conflicts returned by completed audit checks.</p>
        </div>

        <button className="secondary-button button-small" onClick={() => void loadAudits()} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading && <p className="muted spacer-top">Loading audit results…</p>}
      {error && <p className="error-text spacer-top">{error}</p>}

      {!loading && !error && findings.length === 0 && (
        <div className="empty-state">
          <div>
            <div className="empty-state-icon"><ShieldCheck size={18} /></div>
            <p>No audit findings have been returned. Run an audit check to populate this view.</p>
          </div>
        </div>
      )}

      <div className="list-stack spacer-top">
        {(compact ? findings.slice(0, 3) : findings).map((finding, index) => (
          <AuditCard key={finding.id || index} finding={finding} />
        ))}
      </div>
    </section>
  );
}
