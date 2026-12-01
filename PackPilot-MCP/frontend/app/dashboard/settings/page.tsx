"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, LogOut, ShieldCheck, UserRound } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import { apiGet, apiPost } from "../../../lib/api";
import { getErrorMessage } from "../../../lib/utils";

interface CalendarStatusResponse {
  status?: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [alerts, setAlerts] = useState(true);
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiGet<{ user: { email: string; full_name: string } }>("/auth/me")
      .then(({ user }) => {
        if (active) {
          setEmail(user.email);
          setName(user.full_name);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Account details are unavailable."));
      });
    void apiGet<CalendarStatusResponse>("/calendar/status")
      .then((response) => {
        if (active) setCalendarStatus(response.status ?? "unknown");
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Integration status is unavailable."));
      });
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    try {
      await apiPost("/auth/logout", {});
      router.replace("/login");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Sign out failed."));
    }
  }

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="WORKSPACE PREFERENCES" title="Settings" description="Manage your local profile preferences and check connected service status." action={<button className="danger-button" onClick={signOut}><LogOut size={14} /> Sign out</button>} />
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        <div className="grid-2">
          <section className="panel">
            <div className="panel-title-row"><div><p className="eyebrow">PROFILE</p><h2 className="panel-title">Account details</h2></div><UserRound size={18} color="var(--accent-light)" /></div>
            <div className="form-grid spacer-top">
              <div className="field field-wide"><label htmlFor="profile-name">Display name</label><input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /></div>
              <div className="field field-wide"><label htmlFor="profile-email">Account email</label><input id="profile-email" type="email" value={email} readOnly placeholder="Sign in to see your account email" /></div>
              <div className="field field-wide"><label htmlFor="timezone">Time zone</label><select id="timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}><option value="UTC">UTC</option><option value="America/New_York">America / New York</option><option value="Europe/London">Europe / London</option><option value="Asia/Kolkata">Asia / Kolkata</option><option value="Asia/Tokyo">Asia / Tokyo</option></select></div>
            </div>
          </section>
          <section className="panel">
            <div className="panel-title-row"><div><p className="eyebrow">INTEGRATIONS</p><h2 className="panel-title">Connected services</h2></div><CalendarDays size={18} color="var(--accent-light)" /></div>
            <div className="list-row spacer-top"><div><p className="list-row-title">Calendar</p><p className="list-row-detail">Connection state from /calendar/status</p></div><span className={`status-pill ${calendarStatus === "connected" ? "status-success" : "status-neutral"}`}>{calendarStatus || "Checking"}</span></div>
            <div className="notice spacer-top"><ShieldCheck size={16} />API status is displayed as reported. No integration settings are changed here.</div>
          </section>
        </div>
        <section className="panel spacer-top-lg">
          <div className="panel-title-row"><div><p className="eyebrow">PREFERENCES · LOCAL DEMO</p><h2 className="panel-title">Notifications</h2><p className="panel-subtitle">These preferences are in-memory only; the backend has no preferences endpoint.</p></div><Bell size={18} color="var(--accent-light)" /></div>
          <label className="check-row spacer-top" htmlFor="alerts-toggle"><input id="alerts-toggle" type="checkbox" checked={alerts} onChange={(event) => setAlerts(event.target.checked)} /><span>Show travel alert reminders in this workspace</span></label>
          <p className="muted spacer-top">Current local setting: {alerts ? "enabled" : "disabled"} · Time zone: {timezone}{name ? ` · Display name: ${name}` : ""}</p>
        </section>
      </div>
    </DashboardLayout>
  );
}