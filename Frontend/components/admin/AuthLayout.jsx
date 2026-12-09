import Image from 'next/image';
import { MailIcon } from './authIcons';

// UI-01/02/03 — shared shell for the three unauthenticated admin auth
// pages (/admin/login, /admin/forgot-password, /admin/reset-password), so
// all three stay visually consistent from one place rather than three
// copies of the same layout markup.
//
// Scoped strictly to these pages: AdminShell (components/admin/AdminShell.jsx)
// is NOT modified -- its existing `<main className="min-w-0 flex-1 bg-white">`
// wrapper already gives this component a full-height flex child to center
// within (confirmed by reading AdminShell directly), so `min-h-full` here
// is correct and does not fight that wrapper or alter it in any way. No
// other page renders this component, so nothing outside these three pages
// is affected.
//
// Brand assets only: `/images/logo-white.png` is the one real Vyoma logo
// asset in this repo (confirmed — no other variant exists), already used
// at full opacity on a vyoma-blue background in Header.jsx; the header
// band below reuses that exact same proven color pairing, not a new
// color choice. Card styling (`rounded-lg`, `shadow-card`, `border-
// [var(--border-subtle)]`) matches the existing elevated-card convention
// already used by Modal.jsx — same tokens, not new ones.
export function AuthLayout({ children }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-sky-tint px-4 py-10 sm:py-16">
      <div className="w-full max-w-[420px]">
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white shadow-card">
          <div className="flex justify-center bg-vyoma-blue-deep px-8 py-6">
            <Image
              src="/images/logo-white.png"
              alt="Vyoma"
              width={208}
              height={101}
              priority
              className="h-10 w-auto sm:h-12"
            />
          </div>
          <div className="px-6 py-8 sm:px-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

// Shared input styling for every field across all three auth pages, so
// they stay visually identical. `AUTH_INPUT_CLASS` is the plain field
// style (used by PasswordInput, which adds its own right-padding for the
// eye-toggle button); `EmailField` additionally reserves left space for
// MailIcon, matching the same "icon inside the field" language.
export const AUTH_INPUT_CLASS =
  'w-full box-border rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-sans text-base text-charcoal transition-colors duration-[var(--duration-fast)] focus:border-vyoma-blue focus:outline-none';

export function EmailField({ className = '', ...inputProps }) {
  return (
    <div className="relative">
      <MailIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal/40" />
      <input type="email" {...inputProps} className={`${AUTH_INPUT_CLASS} pl-10 ${className}`} />
    </div>
  );
}

export function AuthHeading({ children }) {
  return <h1 className="mb-1.5 font-sans text-h2 font-bold text-vyoma-blue">{children}</h1>;
}

export function AuthDescription({ children }) {
  return <p className="mb-6 font-sans text-sm leading-relaxed text-charcoal/80">{children}</p>;
}
