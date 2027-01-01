'use client';

import { useEffect, useRef, useState } from 'react';
import { getDashboardMetrics } from './kpiDashboardData.mjs';
import { countUpFrame, parseCountUp } from './metricCountUp.mjs';

function animatedDisplay(rawDisplay, progress) {
  if (progress >= 1) return rawDisplay;
  const parsed = parseCountUp(rawDisplay);
  return parsed ? countUpFrame(parsed, progress) : rawDisplay;
}

function KpiGauge({ display, fraction, caption, progress }) {
  const N = 40;
  const cx = 130;
  const cy = 128;
  const rI = 78;
  const rO = 104;
  const activeFraction = Math.max(0, Math.min(1, fraction * progress));
  const ticks = [];
  for (let i = 0; i <= N; i++) {
    const ang = ((180 + (i / N) * 180) * Math.PI) / 180;
    const ratio = i / N;
    const lead = ratio <= activeFraction;
    const isLeadingEdge = lead && (i + 1) / N > activeFraction;
    ticks.push({
      x1: cx + rI * Math.cos(ang),
      y1: cy + rI * Math.sin(ang),
      x2: cx + rO * Math.cos(ang),
      y2: cy + rO * Math.sin(ang),
      color: isLeadingEdge
        ? 'var(--color-amber-gold)'
        : lead
          ? 'var(--color-vyoma-blue)'
          : 'rgba(15,98,179,0.20)',
      width: lead ? (isLeadingEdge ? '3.5' : '2.8') : '2.2',
    });
  }
  return (
    <div className="text-center">
      <svg viewBox="0 0 260 150" className="mx-auto block w-full max-w-[260px]">
        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.color}
            strokeWidth={t.width}
            strokeLinecap="round"
            className="transition-colors duration-150"
          />
        ))}
        <text x="130" y="118" textAnchor="middle" className="fill-vyoma-blue font-sans text-[34px] font-bold tabular-nums">
          {animatedDisplay(display, progress)}
        </text>
      </svg>
      <div className="mt-0.5 font-sans text-xs text-charcoal/75">{caption}</div>
    </div>
  );
}

function KpiBars({ heading, bars, progress }) {
  const max = Math.max(...bars.map((b) => b.number), 1);
  return (
    <div>
      {heading && <div className="mb-4 font-display text-lg font-semibold text-vyoma-blue-deep sm:mb-7">{heading}</div>}
      {/* Mobile: horizontal bars so labels never wrap mid-word */}
      <div className="space-y-3 sm:hidden">
        {bars.map((b, i) => (
          <div key={b.slot} className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-sans text-xs">
              <span className="font-medium text-charcoal/85">{b.label}</span>
              <span className="font-semibold text-vyoma-blue-deep tabular-nums">
                {animatedDisplay(b.display, progress)}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-sky-mist">
              <div
                className={`h-full rounded-full transition-[filter] duration-200 ${i % 2 === 0 ? 'bg-vyoma-blue' : 'bg-amber-gold'}`}
                style={{ width: `${Math.max(6, Math.round((b.number / max) * 100 * progress))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      {/* Tablet/Desktop: vertical animated bars */}
      <div className="hidden min-h-[132px] items-end gap-2.5 sm:flex sm:gap-3">
        {bars.map((b, i) => {
          const barHeight = Math.max(6, Math.round((b.number / max) * 104 * progress));
          return (
            <div key={b.slot} className="group/bar flex min-w-0 flex-1 flex-col items-center gap-2">
              <div className="font-sans text-xs font-semibold text-charcoal tabular-nums">
                {animatedDisplay(b.display, progress)}
              </div>
              <div
                className={`w-full max-w-[34px] rounded-t-[6px] transition-[filter] duration-200 group-hover/bar:brightness-110 ${
                  i % 2 === 0 ? 'bg-vyoma-blue' : 'bg-amber-gold'
                }`}
                style={{ height: barHeight }}
              />
              <div className="whitespace-nowrap text-center font-sans text-mini font-medium text-charcoal/80">
                {b.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KpiStat({ value, label, progress }) {
  return (
    <div className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div>
        <div className="font-display text-[28px] font-semibold leading-none text-vyoma-blue-deep tabular-nums">
          {animatedDisplay(value, progress)}
        </div>
        <div className="mt-2 font-sans text-sm leading-normal text-charcoal/80">{label}</div>
      </div>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-vyoma-blue)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
      >
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </div>
  );
}

export function KpiDashboard({ input, impact, overview }) {
  const metrics = getDashboardMetrics(input, impact, overview);
  const containerRef = useRef(null);
  const animatedRef = useRef(false);
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    if (!metrics.visible) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setProgress(1);
      return undefined;
    }

    let rafId = null;
    const startAnimation = () => {
      if (animatedRef.current) return;
      animatedRef.current = true;
      setProgress(0.05);
      const duration = 1150;
      const start = performance.now();
      const tick = (now) => {
        const raw = Math.max(0, Math.min((now - start) / duration, 1));
        const eased = 1 - (1 - raw) ** 3;
        setProgress(eased);
        if (raw < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };
      rafId = requestAnimationFrame(tick);
    };

    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      startAnimation();
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          startAnimation();
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [metrics.visible]);

  // "Show this overview" switched off in the Impact Overview tab.
  if (!metrics.visible) return null;
  const bars = metrics.bars.filter((b) => b.ok);

  return (
    <section className="bg-white px-6 pb-4 pt-7 sm:px-8">
      <div
        ref={containerRef}
        className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-7 rounded-2xl border border-vyoma-blue/12 bg-gradient-to-br from-sky-mist/80 via-sky-tint to-white p-6 shadow-card sm:grid-cols-2 sm:p-7 lg:grid-cols-[minmax(300px,1.4fr)_minmax(220px,1fr)_minmax(180px,0.85fr)_minmax(180px,0.85fr)]"
      >
        <KpiBars heading={metrics.heading} bars={bars} progress={progress} />
        {metrics.progress.ok ? (
          <KpiGauge
            display={metrics.progress.display}
            fraction={metrics.progress.fraction}
            caption={metrics.progress.caption}
            progress={progress}
          />
        ) : (
          <div aria-hidden="true" />
        )}
        {metrics.stats.map((s) =>
          s.ok ? <KpiStat key={s.slot} value={s.display} label={s.label} progress={progress} /> : <div key={s.slot} aria-hidden="true" />,
        )}
      </div>
    </section>
  );
}
