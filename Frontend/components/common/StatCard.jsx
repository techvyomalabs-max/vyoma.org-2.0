export function StatCard({ value, label }) {
  return (
    <div
      className="bg-white border border-[var(--border-subtle)] rounded-md p-5 shadow-card
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:scale-[1.06] hover:shadow-hover"
    >
      <div className="font-sans font-bold text-[28px] text-vyoma-blue">{value}</div>
      <div className="font-sans text-base text-charcoal mt-1">{label}</div>
    </div>
  );
}
