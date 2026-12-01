"use client";

import { useEffect, useRef, useState } from "react";

export default function AnimatedNumber({
  value,
  suffix = "",
  durationMs = 520,
}: {
  value: number;
  suffix?: string;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const startValue = previousRef.current;
    const targetValue = value;
    if (startValue === targetValue) {
      setDisplay(targetValue);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startValue + (targetValue - startValue) * eased;
      setDisplay(Number.isInteger(targetValue) ? Math.round(next) : Number(next.toFixed(1)));
      if (t < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        previousRef.current = targetValue;
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [value, durationMs]);

  return (
    <>
      {display}
      {suffix}
    </>
  );
}
