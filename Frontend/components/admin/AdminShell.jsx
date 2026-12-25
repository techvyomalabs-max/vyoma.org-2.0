'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { departmentNavFor, coreDepartmentNavFor, homePathFor, roleLabelFor } from '@/lib/adminAccess';

function DashboardIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <rect x="2" y="2" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11" y="2" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="2" y="11" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11" y="11" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ContentIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M5 2.5h7l3 3v12a.5.5 0 0 1-.5.5h-9.5a.5.5 0 0 1-.5-.5v-14a.5.5 0 0 1 .5-.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M7 9h6M7 12.5h6M7 16h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function FormsIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <rect x="4" y="3.5" width="12" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="7" y="2" width="6" height="3" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 9.5h6M7 13h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MediaIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="7" cy="8" r="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.5 14.5 8 10l2.5 2.5L14 9l2.5 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DonationsIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 6.5v7M7.8 8.2c0-1 .9-1.7 2.2-1.7s2.2.7 2.2 1.6c0 2.2-4.4 1.1-4.4 3.3 0 .9 1 1.6 2.2 1.6s2.2-.7 2.2-1.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function UsersIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <circle cx="7.5" cy="6.5" r="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.5 16c0-2.8 2.2-5 5-5s5 2.2 5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="14.5" cy="6" r="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12.8 11.2c2.4.3 4.2 2.3 4.2 4.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TransactionsIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <rect x="2.5" y="4" width="15" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.5 8h15" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 12h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AuditIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M5 2.5h7l3 3v12a.5.5 0 0 1-.5.5h-9.5a.5.5 0 0 1-.5-.5v-14a.5.5 0 0 1 .5-.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M7 9.5h6M7 13h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7 6h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function RedirectIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M3 6h9a3.5 3.5 0 0 1 3.5 3.5v0A3.5 3.5 0 0 1 12 13H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8.5 10 6 13l2.5 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProfileIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <circle cx="10" cy="7" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4 16.5c0-3 2.7-5.5 6-5.5s6 2.5 6 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SettingsIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M3 5h9M15 5h2M3 10h2M8 10h9M3 15h9M15 15h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="5" r="1.6" fill="currentColor" />
      <circle cx="5" cy="10" r="1.6" fill="currentColor" />
      <circle cx="12" cy="15" r="1.6" fill="currentColor" />
    </svg>
  );
}

function ChevronIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M7 5l6 5-6 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

// Target information architecture (per the approved CMS redesign): "Website
// Content" is its own group, grouped by public page, kept visually separate
// from operational admin areas. `roles` (omitted = visible to every
// authenticated role) gates Users and Audit Logs to super_admin only — both
// are backend-enforced regardless (Users: requireRole('super_admin') on
// every route; Audit Logs: same), this is purely so admin never sees a nav
// entry that would just 403. Donations (transactions) and Redirects have no
// `roles` restriction: the `admin` role already holds donations:read and
// redirects:read/write, so both are genuinely usable by either role.
const NAV = [
  { type: 'link', href: '/admin/dashboard', label: 'Dashboard', Icon: DashboardIcon },
  {
    type: 'group',
    key: 'website-content',
    label: 'Website Content',
    Icon: ContentIcon,
    items: [
      { href: '/admin/content/home', label: 'Home' },
      { href: '/admin/content/about', label: 'About' },
      { href: '/admin/content/our-work', label: 'Our Work' },
      { href: '/admin/content/impact', label: 'Impact' },
      { href: '/admin/content/credibility', label: 'Credibility' },
      { href: '/admin/content/join-us', label: 'Join Us' },
      { href: '/admin/content/donate', label: 'Donate' },
      { href: '/admin/content/faq', label: 'FAQ' },
      { href: '/admin/content/contact', label: 'Contact' },
      { href: '/admin/content/blog', label: 'Blog' },
      { href: '/admin/content/testimonials', label: 'Testimonials' },
      { href: '/admin/content/events', label: 'Events' },
      { href: '/admin/content/gallery', label: 'Gallery' },
      { href: '/admin/content/newsletter', label: 'Newsletter' },
      { href: '/admin/content/privacy', label: 'Privacy Policy' },
      { href: '/admin/content/terms', label: 'Terms & Conditions' },
      { href: '/admin/content', label: 'All other pages (legacy editor)' },
    ],
  },
  { type: 'link', href: '/admin/users', label: 'Users', Icon: UsersIcon, roles: ['super_admin'] },
  { type: 'link', href: '/admin/donations/transactions', label: 'Donations', Icon: TransactionsIcon },
  { type: 'link', href: '/admin/audit-logs', label: 'Audit Logs', Icon: AuditIcon, roles: ['super_admin'] },
  { type: 'link', href: '/admin/redirects', label: 'Redirects', Icon: RedirectIcon },
  { type: 'link', href: '/admin/donations/schemes', label: 'Donation Schemes', Icon: DonationsIcon },
  { type: 'link', href: '/admin/media', label: 'Media', Icon: MediaIcon },
  { type: 'link', href: '/admin/forms', label: 'Forms', Icon: FormsIcon },
  { type: 'link', href: '/admin/settings', label: 'Settings', Icon: SettingsIcon },
  // Task 7D.6 — visible to every authenticated role (no `roles` restriction):
  // changing one's own password is not a privileged action, unlike Users/
  // Audit Logs above.
  { type: 'link', href: '/admin/profile', label: 'My Profile', Icon: ProfileIcon },
];

function isActive(pathname, href) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ href, label, Icon, active, onNavigate }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 font-sans text-sm font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
        active ? 'bg-vyoma-blue text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
      }`}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      {label}
    </Link>
  );
}

function NavGroup({ group, pathname, onNavigate }) {
  const groupActive = group.items.some((item) => isActive(pathname, item.href));
  const [open, setOpen] = useState(true); // default-expanded — currently the only group, and small

  return (
    <div className="my-0.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 font-sans text-sm font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          groupActive ? 'text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
        }`}
      >
        <group.Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronIcon className={`h-3.5 w-3.5 shrink-0 transition-transform duration-[var(--duration-fast)] ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-white/15 pl-3">
          {group.items.map((item) => (
            <NavLink key={item.href} href={item.href} label={item.label} active={isActive(pathname, item.href)} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}

// Department sessions: only their own department's screens, each shown only
// when the effective permissions (GET /auth/me) include what that screen's
// API requires -- plus My Profile. Exact-match activity for the overview so
// it is not highlighted on every sub-screen.
function DepartmentSidebarNav({ items, pathname, onNavigate }) {
  return (
    <nav aria-label="Department navigation" className="flex flex-col gap-0.5 px-2">
      {items.map((item, index) => (
        <NavLink
          key={item.href}
          href={item.href}
          label={item.label}
          Icon={index === 0 ? DashboardIcon : ContentIcon}
          active={index === 0 ? pathname === item.href : isActive(pathname, item.href)}
          onNavigate={onNavigate}
        />
      ))}
      <NavLink href="/admin/profile" label="My Profile" Icon={ProfileIcon} active={isActive(pathname, '/admin/profile')} onNavigate={onNavigate} />
    </nav>
  );
}

function SidebarNav({ pathname, user, profile, onNavigate }) {
  const departmentItems = departmentNavFor(profile);
  if (departmentItems) return <DepartmentSidebarNav items={departmentItems} pathname={pathname} onNavigate={onNavigate} />;
  // Core administrators: the existing navigation, unchanged, plus a grouped
  // Departments section only for sessions holding department dashboard
  // permissions or approval authority (Super Admin). Admin sees no change.
  const extra = coreDepartmentNavFor(profile);
  const entries = NAV.filter((entry) => !entry.roles || entry.roles.includes(user?.roleKey));
  const withDepartments = extra.length
    ? [...entries.slice(0, -1), { type: 'group', key: 'departments', label: 'Departments', Icon: DashboardIcon, items: extra }, entries[entries.length - 1]]
    : entries;
  return (
    <nav className="flex flex-col gap-0.5 px-2">
      {withDepartments.map((entry) =>
        entry.type === 'group' ? (
          <NavGroup key={entry.key} group={entry} pathname={pathname} onNavigate={onNavigate} />
        ) : (
          <NavLink key={entry.href} href={entry.href} label={entry.label} Icon={entry.Icon} active={isActive(pathname, entry.href)} onNavigate={onNavigate} />
        )
      )}
    </nav>
  );
}

// WordPress-admin-style shell: slim top bar for site identity/session info, a
// dark left sidebar (collapsible groups, role-filtered) with icon+label
// navigation, content to the right. Below `md` the sidebar becomes a
// slide-out drawer behind a hamburger button — there was no mobile handling
// at all before this pass.
export function AdminShell({ children }) {
  const { status, user, logout, profile } = useAdminAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // No chrome on the login page or during the loading/unauthenticated states
  // -- this naturally covers /admin/login with no path-based special-casing.
  //
  // Bug fix (Task 7D.11, confirmed via real browser testing): this used to
  // `return children` directly whenever not authenticated, and only return
  // the wrapper <div>/<header>/<aside>/<main> tree once authenticated. The
  // instant `status` flips to 'authenticated' (e.g. mid-MFA-enrollment,
  // before the login page has shown the user their one-time recovery
  // codes), AdminShell's own returned element tree changes shape at the
  // exact position `children` sits in -- from "children's own root
  // element" directly to "a brand new wrapper div with children nested
  // inside <main>". React reconciles by element type at each tree
  // position, and a root-type change like that is treated as a totally
  // different subtree: it unmounts the old one -- destroying every hook's
  // state in it, including the login page's own `recoveryCodes` state and
  // the ref meant to guard its auto-redirect -- and mounts a fresh
  // instance from scratch. That fresh instance has no recovery codes and
  // no guard, so it immediately redirects to the dashboard: a real Super
  // Admin never saw their recovery codes at all. The fix keeps the exact
  // same wrapper tree shape on every render regardless of `status`, with
  // only the chrome itself (header/sidebar/drawer) conditionally included
  // as siblings -- `<main>{children}</main>` always sits at the same,
  // stable position, so `children` is never torn down by a status change.
  const authed = status === 'authenticated';

  return (
    // The shell is exactly one viewport tall (the dynamic viewport where
    // supported, so mobile browser toolbars never hide the bottom of the
    // page); <main> is the only page scroll area.
    <div className="flex h-screen flex-col overflow-hidden supports-[height:100dvh]:h-dvh">
      {authed && (
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-vyoma-blue-darker px-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded p-1 text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white md:hidden"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <Link
              href={homePathFor(profile)}
              className="flex items-center gap-2 font-display text-base font-bold text-white hover:text-sky-accent"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-vyoma-blue font-sans text-xs font-bold text-white">
                V
              </span>
              Vyoma Admin
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-lg border border-white/25 bg-white/10 px-3 py-1 font-sans text-xs font-semibold text-white transition-colors hover:bg-white hover:text-vyoma-blue-deep sm:inline-flex"
            >
              View site ↗
            </Link>
            <span className="hidden items-center gap-1.5 font-sans text-xs text-white/90 sm:inline-flex">
              <span>{user?.name}</span>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-sky-accent">
                {profile ? roleLabelFor(profile) : user?.roleKey}
              </span>
            </span>
            <button
              onClick={logout}
              className="cursor-pointer rounded-lg border border-white/30 px-3 py-1 font-sans text-xs font-semibold text-white transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              Log out
            </button>
          </div>
        </header>
      )}
      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        {authed && (
          <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-white/10 bg-vyoma-blue-darker py-3 md:block">
            <SidebarNav pathname={pathname} user={user} profile={profile} />
          </aside>
        )}

        {/* Mobile drawer */}
        {authed && mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-64 overflow-y-auto bg-vyoma-blue-darker py-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/10 px-4 pb-2.5">
                <span className="font-sans text-sm font-semibold text-white">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation"
                  className="rounded px-2 py-0.5 font-sans text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <SidebarNav pathname={pathname} user={user} profile={profile} onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        )}

        {/* relative: absolutely positioned content (such as screen-reader-only
            text) is placed inside this scroll area, never relative to the
            document, where it would add a second page scrollbar and blank
            space below the shell. */}
        <main className="relative min-w-0 flex-1 overflow-y-auto bg-sky-tint">{children}</main>
      </div>
    </div>
  );
}
