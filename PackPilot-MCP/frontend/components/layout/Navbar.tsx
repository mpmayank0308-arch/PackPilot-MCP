"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarClock, LogOut } from "lucide-react";
import { apiPost } from "../../lib/api";
import type { AuthenticatedUser } from "../../lib/auth";
import { getErrorMessage } from "../../lib/utils";
import ThemeToggle from "../theme/ThemeToggle";

const labels: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/trips": "My trips",
  "/dashboard/audits": "Audits",
  "/dashboard/calendar": "Calendar",
  "/dashboard/packing": "Packing",
  "/dashboard/readiness": "Prep & conflicts",
  "/dashboard/refunds": "Refunds & claims",
  "/dashboard/settings": "Settings",
  "/admin": "Admin console",
};

export default function Navbar({ user }: { user: AuthenticatedUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const section = pathname.startsWith("/admin") ? "Admin console" : labels[pathname] || "Workspace";
  const [dateLabel, setDateLabel] = useState("");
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
    setDateLabel(
      new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(new Date()),
    );
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <p className="topbar-section">{section}</p>
        <p className="topbar-date">
          <CalendarClock size={12} /> {dateLabel || "Local date"}
        </p>
      </div>

      <div className="topbar-actions">
        <ThemeToggle compact />
        <Link href="/dashboard/settings" className="user-chip" title="Account settings">
          <span className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</span>
          <span className="user-chip-email">{user.full_name}</span>
        </Link>
        <button
          type="button"
          className="ghost-button button-small"
          onClick={() => void signOut()}
          disabled={loggingOut}
        >
          <LogOut size={13} /> {loggingOut ? "Signing out…" : "Sign out"}
        </button>
        {logoutError && (
          <span className="error-text" role="alert">
            {logoutError}
          </span>
        )}
      </div>
    </header>
  );
}
