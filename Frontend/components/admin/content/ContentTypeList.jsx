'use client';

import Link from 'next/link';

export function ContentTypeList({ types }) {
  if (!types.length) {
    return <p className="font-sans text-sm text-charcoal/60">No content types found.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {types.map((type) => (
        <li key={type}>
          <Link
            href={`/admin/content/${type}`}
            className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] bg-white px-4 py-3 font-sans text-sm font-medium text-vyoma-blue shadow-sm transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:bg-sky-mist/50 hover:shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <span>{type}</span>
            <span aria-hidden="true" className="text-charcoal/50">→</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
