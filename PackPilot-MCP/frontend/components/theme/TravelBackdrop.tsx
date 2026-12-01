"use client";

import type { CSSProperties } from "react";

interface CalmCraft {
  id: string;
  kind: "jet" | "airliner";
  top: string;
  durationSec: number;
  delaySec: number;
  scale: number;
  tiltDeg: number;
  reverse?: boolean;
}

const CALM_LANES: CalmCraft[] = [
  { id: "calm-jet", kind: "jet", top: "14%", durationSec: 42, delaySec: -8, scale: 0.92, tiltDeg: -3 },
  { id: "calm-airliner", kind: "airliner", top: "72%", durationSec: 54, delaySec: -26, scale: 0.84, tiltDeg: 2, reverse: true },
];

function MinimalJetSvg() {
  return (
    <svg viewBox="0 0 140 44" className="craft-svg craft-fighter" aria-hidden="true">
      <line x1="0" y1="22" x2="48" y2="22" className="craft-contrail" />
      <path
        d="M52 20 L74 20 L88 6 L94 6 L88 20 L116 20 L132 22 L116 24 L88 24 L94 38 L88 38 L74 24 L52 24 L45 30 L41 30 L46 22 L41 14 L45 14 Z"
        fill="currentColor"
      />
    </svg>
  );
}

function MinimalAirlinerSvg() {
  return (
    <svg viewBox="0 0 144 46" className="craft-svg craft-airliner" aria-hidden="true">
      <line x1="0" y1="23" x2="46" y2="23" className="craft-contrail" />
      <path
        d="M48 21 L76 21 L92 6 L98 6 L90 21 L120 21 C128 21 134 22 136 23 C134 24 128 25 120 25 L90 25 L98 40 L92 40 L76 25 L48 25 L40 32 L36 32 L41 23 L36 14 L40 14 Z"
        fill="currentColor"
      />
    </svg>
  );
}

export default function TravelBackdrop() {
  return (
    <div className="travel-backdrop" aria-hidden="true">
      <div className="backdrop-ambient-glow" />
      <div className="backdrop-dots" />
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="backdrop-arcs">
        <circle cx="1180" cy="140" r="420" className="backdrop-arc-line" />
        <circle cx="240" cy="780" r="360" className="backdrop-arc-line" />
      </svg>

      <div className="sky-corridor">
        {CALM_LANES.map((craft) => {
          const style: CSSProperties = {
            top: craft.top,
            animationDuration: `${craft.durationSec}s`,
            animationDelay: `${craft.delaySec}s`,
            ["--craft-scale" as string]: craft.scale,
            ["--craft-tilt" as string]: `${craft.tiltDeg}deg`,
          };
          return (
            <div
              key={craft.id}
              className={`sky-lane ${craft.reverse ? "is-reverse" : ""}`}
              style={style}
            >
              {craft.kind === "jet" ? <MinimalJetSvg /> : <MinimalAirlinerSvg />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
