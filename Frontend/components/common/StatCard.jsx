export function StatCard({ value, label, icon }) {
  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-white p-5 shadow-card flex h-full flex-col justify-between
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div>
        {icon && (
          <div className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-tint text-vyoma-blue">
            {icon}
          </div>
        )}
        <div className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep tabular-nums sm:text-[30px]">
          {value}
        </div>
      </div>
      <div className="mt-2 font-sans text-[13px] font-medium leading-snug text-charcoal/80">{label}</div>
    </div>
  );
}
