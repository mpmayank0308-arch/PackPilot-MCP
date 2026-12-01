import Link from "next/link";

export default function NotFound() {
  return (
    <main className="auth-shell">
      <section className="auth-card-wrap">
        <div className="auth-card">
          <p className="eyebrow">404 · ROUTE NOT FOUND</p>
          <h1 className="page-title">This trip does not exist.</h1>
          <p className="muted">The page may have moved or the address may be incorrect.</p>
          <Link href="/dashboard" className="primary-button spacer-top">Return to dashboard</Link>
        </div>
      </section>
    </main>
  );
}
