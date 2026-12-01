"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "./Sidebar";
import Navbar from "./Navbar";
import WorkflowProgress from "./WorkflowProgress";
import { apiGet, ApiRequestError } from "../../lib/api";
import type { AuthenticatedUser } from "../../lib/auth";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [error, setError] = useState("");

  const loadUser = useCallback(async () => {
    setError("");
    try {
      const response = await apiGet<{ user: AuthenticatedUser }>("/auth/me");
      setUser(response.user);
    } catch (reason: unknown) {
      if (reason instanceof ApiRequestError && reason.status === 401) {
        router.replace("/login");
        return;
      }
      setError(reason instanceof Error ? reason.message : "Could not verify your session.");
    }
  }, [router]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  if (!user) {
    return (
      <main className="auth-check">
        {error ? (
          <>
            <p className="notice notice-error">{error}</p>
            <button type="button" className="primary-button" onClick={() => void loadUser()}>
              Retry session check
            </button>
          </>
        ) : (
          <p className="muted" role="status">Checking your PackPilot session…</p>
        )}
      </main>
    );
  }

  return (
    <div className="dashboard-shell">
      <Sidebar />
      <main className="dashboard-main">
        <Navbar user={user} />
        <WorkflowProgress />
        {children}
      </main>
    </div>
  );
}
