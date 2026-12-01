"use client";

import { useEffect, useState } from "react";
import { apiGet } from "../../lib/api";

interface EmailResponse {
  count?: number;
}

interface CalendarResponse {
  status?: string;
}

interface AuditResponse {
  total_checks?: number;
  collisions?: number;
}

interface ApprovalResponse {
  approvals?: unknown[];
}

export default function WorkflowProgress() {
  const [emailCount, setEmailCount] = useState<number | null>(null);
  const [calendarStatus, setCalendarStatus] = useState("checking");
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [approvalCount, setApprovalCount] = useState<number | null>(null);
  const [voiceAvailable, setVoiceAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    setVoiceAvailable("speechSynthesis" in window);
    void Promise.allSettled([
      apiGet<EmailResponse>("/email/extracted"),
      apiGet<CalendarResponse>("/calendar/status"),
      apiGet<AuditResponse>("/audits/summary"),
      apiGet<ApprovalResponse>("/approvals/"),
    ]).then(([emailResult, calendarResult, auditResult, approvalResult]) => {
      if (!active) return;
      if (emailResult.status === "fulfilled" && typeof emailResult.value.count === "number") {
        setEmailCount(emailResult.value.count);
      }
      if (calendarResult.status === "fulfilled") {
        setCalendarStatus(calendarResult.value.status || "unknown");
      } else {
        setCalendarStatus("unavailable");
      }
      if (auditResult.status === "fulfilled") setAudit(auditResult.value);
      if (approvalResult.status === "fulfilled") {
        setApprovalCount(Array.isArray(approvalResult.value.approvals) ? approvalResult.value.approvals.length : null);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const steps = [
    {
      number: "01",
      title: "MCP read audit",
      detail: emailCount === null
        ? `Email data unavailable · Calendar ${calendarStatus.replaceAll("_", " ")}`
        : `${emailCount} extracted email records · Calendar ${calendarStatus.replaceAll("_", " ")}`,
      state: emailCount !== null ? "available" : "unknown",
    },
    {
      number: "02",
      title: "Score & collisions",
      detail: audit
        ? `${audit.total_checks ?? 0} checks · ${audit.collisions ?? 0} conflicts`
        : "Audit summary unavailable",
      state: (audit?.total_checks ?? 0) > 0 ? "available" : "pending",
    },
    {
      number: "03",
      title: "Gated diff approval",
      detail: approvalCount === null
        ? "Approval state unavailable; execution is not configured"
        : `${approvalCount} approval records · execution not configured`,
      state: "limited",
    },
    {
      number: "04",
      title: "Voice briefing",
      detail: voiceAvailable ? "Browser speech fallback · no ElevenLabs audio" : "Browser speech unavailable",
      state: voiceAvailable ? "available" : "unknown",
    },
  ];

  return (
    <section className="workflow-progress" aria-label="Travel workflow status">
      <div className="workflow-progress-heading">
        <div>
          <p className="eyebrow">TRAVEL WORKFLOW</p>
          <p className="workflow-progress-note">Status reflects existing API responses; no external write is performed here.</p>
        </div>
        <span className="status-pill status-neutral">MCP server status not exposed</span>
      </div>
      <ol className="workflow-steps">
        {steps.map((step) => (
          <li className={`workflow-step workflow-step-${step.state}`} key={step.number}>
            <span className="workflow-step-number">{step.number}</span>
            <div>
              <strong>{step.title}</strong>
              <span>{step.detail}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
