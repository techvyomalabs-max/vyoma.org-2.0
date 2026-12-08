export function TopicPill({ children }) {
  return (
    <span
      className="inline-flex px-5 py-2.5 rounded-pill text-base font-semibold font-sans cursor-default shadow-sm
        border border-vyoma-blue/25 bg-white text-vyoma-blue
        transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]
        hover:-translate-y-0.5 hover:bg-vyoma-blue hover:border-vyoma-blue hover:text-white hover:shadow-card
        motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      {children}
    </span>
  );
}
