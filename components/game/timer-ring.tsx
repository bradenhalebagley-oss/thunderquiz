"use client";

import { useEffect, useRef, useState } from "react";

export function useRemaining(startedAt: number | null, limitSeconds: number, serverNow: number) {
  const [remaining, setRemaining] = useState(limitSeconds);
  const offsetRef = useRef(0);

  useEffect(() => {
    offsetRef.current = serverNow - Date.now();
  }, [serverNow]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      if (startedAt == null) {
        setRemaining(limitSeconds);
      } else {
        const elapsed = Date.now() + offsetRef.current - startedAt;
        setRemaining(Math.max(0, limitSeconds * 1000 - elapsed) / 1000);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [limitSeconds, startedAt]);

  return remaining;
}

export function TimerRing({
  seconds,
  total,
  size = "lg",
}: {
  seconds: number;
  total: number;
  size?: "lg" | "sm";
}) {
  const remaining = Math.ceil(seconds - 0.001);
  const ratio = total <= 0 ? 0 : Math.max(0, Math.min(1, seconds / total));
  const radius = 36;
  const circ = 2 * Math.PI * radius;
  const color = remaining <= 5 ? "#ff5a6a" : remaining <= 10 ? "#f5c518" : "#ffffff";
  const box = size === "lg" ? "size-28" : "size-16";
  const number = size === "lg" ? "text-4xl" : "text-xl";
  return (
    <div className={`relative ${box}`} aria-live="polite" aria-label={`${remaining} seconds left`}>
      <svg viewBox="0 0 88 88" className="size-full -rotate-90">
        <circle cx="44" cy="44" r={radius} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="8" />
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - ratio)}
        />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-black tabular-nums ${number}`}>
        {Math.max(0, remaining)}
      </span>
    </div>
  );
}
