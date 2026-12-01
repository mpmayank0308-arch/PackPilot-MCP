"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  CloudSun,
  Compass,
  Luggage,
  Mail,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import ThemeToggle from "../theme/ThemeToggle";
import AnimatedNumber from "../ui/AnimatedNumber";
import TypewriterText from "../ui/TypewriterText";

interface WorkflowStage {
  id: string;
  step: string;
  title: string;
  summary: string;
  metricLabel: string;
  metricValue: number;
  metricSuffix: string;
  href: string;
  tone: "cyan" | "sky" | "sand" | "amber";
  Icon: typeof Mail;
}

const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    id: "gmail",
    step: "01",
    title: "Gmail booking sync",
    summary: "Reads flight confirmations and hotel check-ins with strict read-only access.",
    metricLabel: "Inbox messages scanned",
    metricValue: 100,
    metricSuffix: " max",
    href: "/dashboard",
    tone: "cyan",
    Icon: Mail,
  },
  {
    id: "calendar",
    step: "02",
    title: "90-day Google Calendar",
    summary: "Lists upcoming events and holds every new calendar write behind your approval.",
    metricLabel: "Lookahead window",
    metricValue: 90,
    metricSuffix: " days",
    href: "/dashboard/calendar",
    tone: "sky",
    Icon: CalendarCheck2,
  },
  {
    id: "packing",
    step: "03",
    title: "Weather-adaptive packing",
    summary: "Combines 16-day Open-Meteo forecasts with trip duration and purpose.",
    metricLabel: "Forecast horizon",
    metricValue: 16,
    metricSuffix: " days",
    href: "/dashboard/packing",
    tone: "sand",
    Icon: CloudSun,
  },
  {
    id: "audits",
    step: "04",
    title: "Collision buffer audit",
    summary: "Checks flight arrival + transit buffer against your scheduled calendar meetings.",
    metricLabel: "Default transit buffer",
    metricValue: 60,
    metricSuffix: " min",
    href: "/dashboard/audits",
    tone: "amber",
    Icon: ShieldCheck,
  },
];

export default function HomeLanding() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((idx) => (idx + 1) % WORKFLOW_STAGES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  const activeStage = WORKFLOW_STAGES[activeIndex];
  const progressPercent = ((activeIndex + 1) / WORKFLOW_STAGES.length) * 100;

  return (
    <div className="home-shell">
      <header className="home-nav">
        <Link href="/" className="home-brand">
          <img src="/packpilot-logo.jpeg" alt="PackPilot" className="brand-logo-img" />
          <div>
            <strong>PACKPILOT</strong>
            <span>TRAVEL WORKSPACE</span>
          </div>
        </Link>

        <div className="home-nav-actions">
          <ThemeToggle compact />
          <Link href="/login" className="secondary-button button-small">
            Sign in
          </Link>
          <Link href="/signup" className="primary-button button-small">
            <UserPlus size={13} /> Get started
          </Link>
        </div>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <div className="home-hero-copy">
            <p className="eyebrow">MINIMALIST TRAVEL OPERATIONS</p>
            <h1 className="home-hero-title">
              <TypewriterText text="Calm, connected planning for every trip." speedMs={22} />
            </h1>
            <p className="home-hero-subtitle">
              Sync bookings from Gmail, review 90 days of Google Calendar events with approval-gated
              writes, and pack for real destination weather—without noisy dashboards.
            </p>

            <div className="home-cta-row">
              <Link href="/dashboard" className="primary-button">
                <Compass size={15} /> Open Workspace <ArrowRight size={14} />
              </Link>
              <Link href="/signup" className="secondary-button">
                Create Account
              </Link>
            </div>
          </div>

          <div className="home-radar-card panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">WORKFLOW ENGINE</p>
                <h2 className="panel-title">
                  {activeStage.step} · {activeStage.title}
                </h2>
              </div>
              <span className="stat-icon">
                <activeStage.Icon size={16} />
              </span>
            </div>

            <p className="home-stage-copy">{activeStage.summary}</p>

            <div className="home-progress-track" aria-hidden="true">
              <div
                className="home-progress-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="home-telemetry-grid">
              <div className="home-telemetry-cell">
                <span>{activeStage.metricLabel}</span>
                <strong>
                  <AnimatedNumber
                    value={activeStage.metricValue}
                    suffix={activeStage.metricSuffix}
                  />
                </strong>
              </div>
              <div className="home-telemetry-cell">
                <span>Active stage</span>
                <strong>
                  <AnimatedNumber value={activeIndex + 1} /> / {WORKFLOW_STAGES.length}
                </strong>
              </div>
            </div>

            <div className="home-route-selector">
              {WORKFLOW_STAGES.map((stage, idx) => (
                <button
                  key={stage.id}
                  type="button"
                  data-tab-tone={stage.tone}
                  className={`home-route-tab ${idx === activeIndex ? "is-active" : ""}`}
                  onClick={() => setActiveIndex(idx)}
                >
                  {stage.step} · {stage.title.split(" ")[0]}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="home-feature-grid" aria-label="Workspace modules">
          {WORKFLOW_STAGES.map((stage) => (
            <Link
              key={stage.id}
              href={stage.href}
              data-tab-tone={stage.tone}
              className="panel home-feature-card"
            >
              <div className="home-feature-head">
                <span className="eyebrow">{stage.step}</span>
                <span className="stat-icon">
                  <stage.Icon size={15} />
                </span>
              </div>
              <h3>{stage.title}</h3>
              <p>{stage.summary}</p>
            </Link>
          ))}
        </section>

        <section className="panel home-bottom-banner">
          <div className="home-bottom-copy">
            <p className="eyebrow">READY WHEN YOU ARE</p>
            <h2>8-character fast signup. Your calendar stays untouched until you approve.</h2>
          </div>
          <div className="home-cta-row">
            <Link href="/dashboard/packing" className="secondary-button">
              <Luggage size={15} /> Packing List
            </Link>
            <Link href="/dashboard/calendar" className="primary-button">
              <CalendarCheck2 size={15} /> Calendar
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
