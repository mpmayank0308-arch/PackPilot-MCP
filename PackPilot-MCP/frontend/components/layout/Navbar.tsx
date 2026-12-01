"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ClipboardList, LogOut, Plane, ScanLine } from "lucide-react";
import { apiGet, apiPost } from "../../lib/api";
import type { AuthenticatedUser } from "../../lib/auth";
import { getErrorMessage } from "../../lib/utils";

const labels: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/architecture": "MCP architecture",
  "/dashboard/trips": "My trips",
  "/dashboard/audits": "Audits",
  "/dashboard/calendar": "Calendar",
  "/dashboard/packing": "Packing",
  "/dashboard/readiness": "Readiness",
  "/dashboard/settings": "Settings",
  "/admin": "Admin console",
};

export default function Navbar({ user }: { user: AuthenticatedUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const section = pathname.startsWith("/admin") ? "Admin console" : labels[pathname] || "Workspace";
  const [dateLabel, setDateLabel] = useState("");
  const [auditCount, setAuditCount] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function signOut() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await apiPost<{ message: string }>("/auth/logout", {});
      router.replace("/login");
    } catch (reason: unknown) {
      setLogoutError(getErrorMessage(reason, "Sign out failed."));
      setLoggingOut(false);
    }
  }

  useEffect(() => {
    setDateLabel(new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date()));
    let active = true;
    void apiGet<{ total_checks?: number }>("/audits/summary")
      .then((response) => {
        if (active && typeof response.total_checks === "number") {
          setAuditCount(response.total_checks);
        }
      })
      .catch(() => {
        if (active) setAuditCount(null);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <div className="topbar-brand-line">
          <span className="topbar-brand-icon"><Plane size={16} /></span>
          <strong>PackPilot MCP</strong>
          <span className="beta-badge">v1.0-BETA</span>
        </div>
        <p className="topbar-date"><CalendarClock size={13} /> {dateLabel || "Local date"} <span>· Team TYCHO · WHACKiest 2026</span></p>
      </div>
      <nav className="topbar-tabs" aria-label="Product views">
        <Link href="/dashboard" className={`topbar-tab ${pathname === "/dashboard" ? "active" : ""}`}>
          Live Trip Command Center
        </Link>
        <Link href="/dashboard/architecture" className={`topbar-tab ${pathname === "/dashboard/architecture" ? "active" : ""}`}>
          MCP Permissions &amp; Architecture
        </Link>
      </nav>
      <div className="topbar-actions">
        <span className="scenario-unavailable" title="Scenario switching and delay simulation are not exposed by the current API.">
          Live API data only
        </span>
        <Link href="/dashboard/audits#audit-check" className="secondary-button button-small">
          <ScanLine size={13} /> Run audit
        </Link>
        <Link href="/dashboard/architecture#audit-log" className="audit-count-link" title={auditCount === null ? "Audit summary unavailable from the API" : "Audit checks reported by the API"}>
          <ClipboardList size={14} /> {auditCount ?? "—"}
        </Link>
        <Link href="/dashboard/settings" className="user-chip" title="Account settings">
          <span className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</span>
          <span className="user-chip-email">{user.full_name}</span>
        </Link>
        <button type="button" className="secondary-button button-small" onClick={() => void signOut()} disabled={loggingOut}>
          <LogOut size={13} /> {loggingOut ? "Signing out…" : "Sign out"}
        </button>
        {logoutError && <span className="error-text" role="alert">{logoutError}</span>}
      </div>
      <span className="sr-only" aria-live="polite">{section}</span>
    </header>
  );
}