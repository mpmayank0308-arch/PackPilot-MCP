"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, UserPlus } from "lucide-react";
import { apiPost } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";
import ThemeToggle from "../../components/theme/ThemeToggle";
import TypewriterText from "../../components/ui/TypewriterText";

interface SignupResponse {
  message?: string;
}

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await apiPost<SignupResponse>("/auth/signup", {
        full_name: fullName,
        email,
        password,
      });
      setPassword("");
      setConfirmPassword("");
      setSuccess(response.message || "Account created. You can now sign in.");
      window.setTimeout(() => router.replace("/login"), 1000);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Account could not be created."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-aside">
        <Link href="/" className="brand">
          <img src="/packpilot-logo.jpeg" alt="PackPilot" className="brand-logo-img" />
          <span>PACKPILOT</span>
        </Link>
        <div>
          <p className="eyebrow">YOUR TRAVEL, IN SYNC</p>
          <h1>Make every trip easier to prepare.</h1>
          <p className="auth-aside-copy">Create an account to keep your PackPilot workspace and trips together.</p>
          <div className="auth-feature-list">
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Secure password hashing</div>
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Persistent server-side sessions</div>
            <div className="auth-feature"><CheckCircle2 size={16} color="var(--mint)" /> Private trip records</div>
          </div>
        </div>
        <p className="muted">PackPilot · Travel operations workspace</p>
      </section>

      <section className="auth-card-wrap">
        <div className="auth-card">
          <div className="auth-card-top">
            <p className="eyebrow">CREATE YOUR ACCOUNT</p>
            <ThemeToggle compact />
          </div>
          <h2><TypewriterText text="Sign up for PackPilot" /></h2>
          <p className="muted">Your password is hashed before it is stored.</p>
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="full-name">Full name</label>
              <input id="full-name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} minLength={2} maxLength={120} required />
            </div>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrap">
                <input id="password" autoComplete="new-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} required />
                <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <span className="field-hint">At least 8 characters (letters or digits).</span>
            </div>
            <div className="field">
              <label htmlFor="confirm-password">Confirm password</label>
              <input id="confirm-password" autoComplete="new-password" type={showPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={128} required />
            </div>
            {error && <div className="notice notice-error" role="alert">{error}</div>}
            {success && <div className="notice notice-success" role="status">{success}</div>}
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? "Creating account…" : <><UserPlus size={15} /> Create account</>}
            </button>
          </form>
          <p className="muted spacer-top">Already have an account? <Link href="/login" className="auth-link">Sign in</Link></p>
        </div>
      </section>
    </main>
  );
}
