"use client";

import { useEffect, useState } from "react";

export default function TypewriterText({
  text,
  speedMs = 26,
  className = "",
}: {
  text: string;
  speedMs?: number;
  className?: string;
}) {
  const [visibleCount, setVisibleCount] = useState(text.length);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setVisibleCount(text.length);
      setTyping(false);
      return;
    }

    setVisibleCount(0);
    setTyping(true);

    let index = 0;
    const interval = window.setInterval(() => {
      index += 1;
      setVisibleCount(index);
      if (index >= text.length) {
        window.clearInterval(interval);
        window.setTimeout(() => setTyping(false), 450);
      }
    }, speedMs);

    return () => window.clearInterval(interval);
  }, [text, speedMs]);

  return (
    <span className={`typewriter-wrap ${className}`.trim()} aria-label={text}>
      <span aria-hidden="true">{text.slice(0, visibleCount)}</span>
      {typing && <span className="typewriter-caret" aria-hidden="true" />}
    </span>
  );
}
