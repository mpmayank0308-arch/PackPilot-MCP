"use client";

import { Plane, ShieldCheck, TrainFront } from "lucide-react";

export interface TrainCarriageItem {
  code: string;
  label: string;
  detail: string;
  tone?: "cyan" | "mint" | "sand" | "violet";
}

const DEFAULT_CARRIAGES: TrainCarriageItem[] = [
  {
    code: "TRN-01",
    label: "PACKPILOT EXPRESS",
    detail: "Live Gmail flight & hotel extraction active",
    tone: "cyan",
  },
  {
    code: "CAL-90",
    label: "CALENDAR SYNC",
    detail: "Primary calendar events synced for next 90 days",
    tone: "mint",
  },
  {
    code: "GATE-02",
    label: "APPROVAL RAIL",
    detail: "Human approval required before calendar writes",
    tone: "sand",
  },
  {
    code: "WX-16",
    label: "OPEN-METEO",
    detail: "16-day destination forecast & packing rules",
    tone: "violet",
  },
  {
    code: "JET-OPS",
    label: "FLIGHT RADAR",
    detail: "Buffer collision audit & arrival readiness check",
    tone: "cyan",
  },
];

function LocomotiveBadge() {
  return (
    <span className="train-locomotive" aria-hidden="true">
      <TrainFront size={15} />
      <span>XP-2026</span>
      <span className="train-loco-beam" />
    </span>
  );
}

export default function TrainTicker({
  items = DEFAULT_CARRIAGES,
  compact = false,
}: {
  items?: TrainCarriageItem[];
  compact?: boolean;
}) {
  const repeated = [...items, ...items];

  return (
    <section
      className={`train-ticker-shell ${compact ? "is-compact" : ""}`}
      aria-label="Live PackPilot transit ticker"
    >
      <div className="train-ticker-badge">
        <span className="train-signal-dot" />
        <Plane size={13} />
        <span>TRANSIT STREAM</span>
      </div>

      <div className="train-track-viewport">
        <div className="train-track-rail" aria-hidden="true" />
        <div className="train-convoy">
          <LocomotiveBadge />
          {repeated.map((item, index) => (
            <div
              key={`${item.code}-${index}`}
              className={`train-carriage tone-${item.tone ?? "cyan"}`}
            >
              <span className="train-coupler" aria-hidden="true" />
              <span className="train-car-code">{item.code}</span>
              <strong className="train-car-label">{item.label}</strong>
              <span className="train-car-detail">{item.detail}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="train-ticker-guard">
        <ShieldCheck size={13} />
        <span>Hover to pause</span>
      </div>
    </section>
  );
}
