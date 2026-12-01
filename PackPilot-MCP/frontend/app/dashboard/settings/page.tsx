"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, LogOut, Mail, Save, ShieldCheck, UserRound } from "lucide-react";
import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import ThemeToggle from "../../../components/theme/ThemeToggle";
import { apiGet, apiPatch, apiPost, apiUrl } from "../../../lib/api";
import { getErrorMessage } from "../../../lib/utils";

interface IntegrationStatusResponse {
  status?: string;
  configured?: boolean;
}

export default function SettingsPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [alerts, setAlerts] = useState(true);
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);
  const [calendarConfigured, setCalendarConfigured] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<string | null>(null);
  const [gmailConfigured, setGmailConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiGet<{ user: { email: string; full_name: string } }>("/auth/me")
      .then(({ user }) => {
        if (active) {
          setEmail(user.email);
          setName(user.full_name);
          try {
            const raw = window.localStorage.getItem(`packpilot_prefs_${user.email}`);
            if (raw) {
              const prefs = JSON.parse(raw) as { timezone?: string; alerts?: boolean };
              if (typeof prefs.timezone === "string") setTimezone(prefs.timezone);
              if (typeof prefs.alerts === "boolean") setAlerts(prefs.alerts);
            }
          } catch {
            // Ignore malformed local preference storage.
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Account details are unavailable."));
      });

    void apiGet<IntegrationStatusResponse>("/calendar/status")
      .then((response) => {
        if (active) {
          setCalendarStatus(response.status ?? "unknown");
          setCalendarConfigured(response.configured === true);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason, "Calendar status is unavailable."));
      });

    void apiGet<IntegrationStatusResponse>("/gmail/status")
      .then((response) => {
        if (active) {
          setGmailStatus(response.status ?? "unknown");
          setGmailConfigured(response.configured === true);
        }
      })
      .catch(() => {
        if (active) setGmailStatus("unknown");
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

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaveMessage("");
    try {
      const updated = await apiPatch<{ user: { full_name: string; email: string } }>("/auth/me", {
        full_name: name,
      });
      setName(updated.user.full_name);
      if (updated.user.email) {
        try {
          window.localStorage.setItem(
            `packpilot_prefs_${updated.user.email}`,
            JSON.stringify({ timezone, alerts }),
          );
        } catch {
          // Ignore storage quota errors.
        }
      }
      setSaveMessage("Settings saved.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Settings could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="WORKSPACE PREFERENCES"
          title="Settings"
          description="Manage your profile, theme, and Google Calendar & Gmail connections."
          action={
            <button type="button" className="danger-button" onClick={signOut}>
              <LogOut size={14} /> Sign out
            </button>
          }
        />
        {error && <div className="notice notice-error spacer-top">{error}</div>}
        {saveMessage && <div className="notice notice-success spacer-top">{saveMessage}</div>}
        <div className="grid-2">
          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">PROFILE &amp; APPEARANCE</p>
                <h2 className="panel-title">Account details</h2>
              </div>
              <UserRound size={18} color="var(--accent-light)" />
            </div>
            <form className="form-grid spacer-top" onSubmit={savePreferences}>
              <div className="field field-wide">
                <label htmlFor="profile-name">Display name</label>
                <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} required placeholder="Your name" />
              </div>
              <div className="field field-wide">
                <label htmlFor="profile-email">Account email</label>
                <input id="profile-email" type="email" value={email} readOnly placeholder="Sign in to see your account email" />
              </div>
              <div className="field">
                <label htmlFor="timezone">Time zone</label>
                <select id="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America / New York</option>
                  <option value="Europe/London">Europe / London</option>
                  <option value="Asia/Kolkata">Asia / Kolkata</option>
                  <option value="Asia/Tokyo">Asia / Tokyo</option>
                </select>
              </div>
              <div className="field">
                <span className="field-label">Theme mode</span>
                <div><ThemeToggle /></div>
              </div>
              <div className="form-actions field-wide">
                <span className="muted">Profile name saves to your account; timezone &amp; alerts save locally.</span>
                <button type="submit" className="primary-button button-small" disabled={saving || !email}>
                  <Save size={13} /> {saving ? "Saving…" : "Save preferences"}
                </button>
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">GOOGLE OAUTH</p>
                <h2 className="panel-title">Connected services</h2>
              </div>
              <CalendarDays size={18} color="var(--accent-light)" />
            </div>

            <div className="list-stack spacer-top">
              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><CalendarDays size={15} /></span>
                  <div>
                    <p className="list-row-title">Google Calendar</p>
                    <p className="list-row-detail">90-day read &amp; approval-gated create</p>
                  </div>
                </div>
                {calendarStatus === "connected" ? (
                  <span className="status-pill status-success">Connected</span>
                ) : calendarConfigured ? (
                  <a href={apiUrl("/calendar/connect")} className="secondary-button button-small">Connect</a>
                ) : (
                  <span className="status-pill status-neutral">{calendarStatus || "Checking"}</span>
                )}
              </div>

              <div className="list-row">
                <div className="list-row-main">
                  <span className="stat-icon"><Mail size={15} /></span>
                  <div>
                    <p className="list-row-title">Gmail (Read-only)</p>
                    <p className="list-row-detail">Extracts flight &amp; hotel bookings</p>
                  </div>
                </div>
                {gmailStatus === "connected" ? (
                  <span className="status-pill status-success">Connected</span>
                ) : gmailConfigured ? (
                  <a href={apiUrl("/gmail/connect")} className="secondary-button button-small">Connect</a>
                ) : (
                  <span className="status-pill status-neutral">{gmailStatus || "Checking"}</span>
                )}
              </div>
            </div>

            <div className="notice spacer-top">
              <ShieldCheck size={16} />
              <span>Signing out disconnects stored Gmail and Calendar tokens cleanly.</span>
            </div>
          </section>
        </div>

        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">PREFERENCES · LOCAL</p>
              <h2 className="panel-title">Notifications</h2>
            </div>
            <Bell size={18} color="var(--accent-light)" />
          </div>
          <label className="check-row spacer-top" htmlFor="alerts-toggle">
            <input
              id="alerts-toggle"
              type="checkbox"
              checked={alerts}
              onChange={(e) => {
                const next = e.target.checked;
                setAlerts(next);
                if (email) {
                  try {
                    window.localStorage.setItem(
                      `packpilot_prefs_${email}`,
                      JSON.stringify({ timezone, alerts: next }),
                    );
                  } catch {
                    // Ignore storage errors.
                  }
                }
              }}
            />
            <span>Show travel alert reminders in this workspace</span>
          </label>
        </section>
      </div>
    </DashboardLayout>
  );
}
