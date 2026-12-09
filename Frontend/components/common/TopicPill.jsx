import Link from 'next/link';

export function TopicPill({ children, href }) {
  const classes =
    'inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-white px-4 py-2 font-sans text-sm font-medium text-vyoma-blue-deep shadow-sm transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:border-vyoma-blue hover:bg-sky-tint hover:text-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue';

  const content = (
    <>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue/70" />
      <span>{children}</span>
    </>
  );

  if (href) {
    return (
      <Link href={href} prefetch={false} className={classes}>
        {content}
      </Link>
    );
  }

  return <span className={`${classes} cursor-default`}>{content}</span>;
}
