export function Card({ index, title, children }) {
  return (
    <div
      className="flex h-full flex-col rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 shadow-card
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:scale-[1.04] hover:border-vyoma-blue/35 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:scale-100"
    >
      {index != null && <div className="mb-2 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">{index}</div>}
      <div className="mb-2.5 font-display text-xl font-semibold leading-snug text-vyoma-blue-deep">{title}</div>
      <div className="font-sans text-[15px] leading-relaxed text-charcoal/80">{children}</div>
    </div>
  );
}
