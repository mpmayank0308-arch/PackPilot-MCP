"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Compass, Eye, EyeOff, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { apiPost } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";
import ThemeToggle from "../../components/theme/ThemeToggle";
import TypewriterText from "../../components/ui/TypewriterText";

interface LoginResponse {
  message?: string;
  user?: unknown;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await apiPost<LoginResponse>("/auth/login", { email, password });
      setPassword("");
      router.replace("/dashboard");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Sign in failed. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-aside">
        <Link href="/dashboard" className="brand">
          <img src="/packpilot-logo.jpeg" alt="PackPilot" className="brand-logo-img" />
          <span>PACKPILOT</span>
        </Link>
        <div>
          <p className="eyebrow">YOUR TRAVEL, IN SYNC</p>
          <h1>Every journey, one step ahead.</h1>
          <p className="auth-aside-copy">
            Bring trip details, schedule checks, and travel preparation into one calm command center.
          </p>
          <div className="auth-feature-list">
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Spot flight &amp; meeting conflicts</div>
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Catch schedule conflicts early</div>
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Keep trip essentials together</div>
          </div>
        </div>
        <p className="muted">PackPilot · Travel operations workspace</p>
      </section>

      <section className="auth-card-wrap">
        <div className="auth-card">
          <div className="auth-card-top">
            <p className="eyebrow">WELCOME BACK</p>
            <ThemeToggle compact />
          </div>
          <h2><TypewriterText text="Sign in to PackPilot" /></h2>
          <p className="muted">Use your PackPilot account credentials.</p>
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                autoComplete="email"
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrap">
                <input
                  autoComplete="current-password"
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                />
                <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {error && <div className="notice notice-error"><ShieldCheck size={16} />{error}</div>}
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? "Signing in…" : <><Compass size={15} /> Sign in</>}
            </button>
          </form>
          <p className="muted spacer-top">
            Your session is held in an HttpOnly cookie and is never stored in browser storage.
          </p>
          <p className="muted spacer-top">New to PackPilot? <Link href="/signup" className="auth-link">Create an account</Link></p>
        </div>
      </section>
    </main>
  );
}