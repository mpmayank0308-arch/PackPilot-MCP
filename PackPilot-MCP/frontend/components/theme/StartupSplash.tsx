"use client";

import { useEffect, useState } from "react";

const SPLASH_KEY = "packpilot_splash_seen";

export default function StartupSplash() {
  const [phase, setPhase] = useState<"entering" | "exiting" | "done">("entering");

  useEffect(() => {
    if (window.sessionStorage.getItem(SPLASH_KEY) === "1") {
      setPhase("done");
      return;
    }
    window.sessionStorage.setItem(SPLASH_KEY, "1");
    const exitTimer = window.setTimeout(() => setPhase("exiting"), 480);
    const doneTimer = window.setTimeout(() => setPhase("done"), 740);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "done") return null;

  return (
    <div
      className={`startup-splash ${phase === "exiting" ? "is-exiting" : ""}`}
      role="status"
      aria-label="PackPilot starting up"
      onClick={() => setPhase("done")}
    >
      <div className="startup-splash-core">
        <div className="startup-ring startup-ring-inner" aria-hidden="true" />
        <div className="startup-logo-frame">
          <img
            src="/packpilot-logo.jpeg"
            alt="PackPilot winged compass logo"
            className="startup-logo-img"
          />
        </div>
        <div className="startup-wordmark">
          <strong>PACKPILOT</strong>
        </div>
      </div>
    </div>
  );
}
