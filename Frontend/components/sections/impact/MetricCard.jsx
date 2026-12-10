'use client';

import { useEffect, useRef, useState } from 'react';

const ACCENT_BORDER = {
  blue: 'border-t-vyoma-blue',
  teal: 'border-t-teal',
  gold: 'border-t-amber-gold',
};

export function MetricCard({ value, label, accent = 'blue' }) {
  const [display, setDisplay] = useState(value);
  const ref = useRef(null);
  const animated = useRef(false);

  useEffect(() => {
    const numMatch = String(value).match(/[\d,]+/);
    if (!numMatch) return;
    const target = parseInt(numMatch[0].replace(/,/g, ''), 10);
    const prefix = String(value).slice(0, numMatch.index);
    const suffix = String(value).slice(numMatch.index + numMatch[0].length);
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting && !animated.current) {
            animated.current = true;
            const duration = 1200;
            const start = performance.now();
            const step = (now) => {
              const p = Math.min((now - start) / duration, 1);
              const eased = 1 - Math.pow(1 - p, 3);
              const current = Math.round(target * eased);
              setDisplay(prefix + current.toLocaleString() + suffix);
              if (p < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }
        });
      },
      { threshold: 0.4 }
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [value]);

  return (
    <div
      ref={ref}
      className={`flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] border-t-[3px] ${ACCENT_BORDER[accent] || ACCENT_BORDER.blue} bg-white p-5 shadow-card
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      <div className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep tabular-nums sm:text-[28px]">
        {display}
      </div>
      <div className="mt-2 font-sans text-sm font-medium leading-snug text-charcoal/80">{label}</div>
    </div>
  );
}
