export function Card({ index, title, children }) {
  return (
    <div
      className="bg-white border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold rounded-md p-6 px-6 shadow-sm
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:scale-[1.04] hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:scale-100"
    >
      {index != null && (
        <div className="inline-block rounded-pill bg-sky-mist px-2.5 py-0.5 font-sans font-bold text-xs tracking-wide text-vyoma-blue mb-3">
          {index}
        </div>
      )}
      <div className="font-sans font-bold text-h3 text-vyoma-blue mb-2">{title}</div>
      <div className="font-sans text-base leading-normal text-charcoal">{children}</div>
    </div>
  );
}
