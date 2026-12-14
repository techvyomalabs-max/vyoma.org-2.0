'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';

function MetricTile({ label, value, loading, href, hint }) {
  const inner = (
    <div className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      {/* Task 7D.12: text-charcoal/60 measured 3.95:1 against this card's
          white background (axe-core, WCAG AA requires 4.5:1) -- /70 clears
          it. Discovered incidentally while re-verifying admin-login's own
          accessibility scan (the full suite's browser session is still
          authenticated at that point, so /admin/login redirects here
          before axe runs -- a test-script labeling quirk, not a login-page
          regression; see the final report). Fixed as a trivial, same-
          pattern extension of the two originally-scoped findings. */}
      <div className="flex items-center justify-between gap-2">
        <div className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{label}</div>
        {href && (
          <span aria-hidden="true" className="text-xs font-semibold text-vyoma-blue/80">
            →
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-20 animate-pulse rounded bg-sky-mist motion-reduce:animate-none" aria-label="Loading" />
      ) : (
        <div className="mt-1 font-display text-3xl font-extrabold tracking-tight text-vyoma-blue-darker tabular-nums">{value}</div>
      )}
      {hint && <div className="mt-1.5 font-sans text-xs text-charcoal/70">{hint}</div>}
    </div>
  );

  return href ? (
    <Link
      href={href}
      className="block rounded-md transition-transform duration-[var(--duration-fast)] hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      {inner}
    </Link>
  ) : (
    inner
  );
}

const QUICK_LINKS = [
  { href: '/admin/content/home', title: 'Home Page', desc: 'Edit hero slides, stats, activities, and sponsors' },
  { href: '/admin/content/blog', title: 'Blog Posts', desc: 'Write, edit, and publish articles' },
  { href: '/admin/media', title: 'Media Library', desc: 'Upload and manage images & assets' },
  { href: '/admin/forms', title: 'Form Submissions', desc: 'Review contact, volunteer, and CSR inquiries' },
  { href: '/admin/donations/schemes', title: 'Donation Schemes', desc: 'Configure causes and suggested amounts' },
  { href: '/admin/settings#cache-engine', title: 'Cache & Speed Engine', desc: 'Turn cache ON/OFF, clear cache & view hit stats' },
  { href: '/admin/settings', title: 'Site Settings', desc: 'Manage social links and global preferences' },
];

function getInitials(name, email) {
  const source = (name || email || 'A').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

// Phase F: every metric here re-uses an existing paginated admin endpoint's
// own `meta.total` (called with limit=1, purely for the count) — no new
// backend endpoint, no fabricated revenue/storage/redirect-hit numbers.
// Which requests fire at all depends on role: a plain `admin` never has
// permission for /admin/users or /admin/audit-logs, so those calls are
// simply never made for that role, rather than made and their 403 hidden.
function DashboardContent() {
  const { user, apiFetch, apiFetchWithMeta } = useAdminAuth();
  const [me, setMe] = useState(null);
  const [donationsTotal, setDonationsTotal] = useState(null);
  const [formsNewTotal, setFormsNewTotal] = useState(null);
  const [usersTotal, setUsersTotal] = useState(null);
  const [recentAudit, setRecentAudit] = useState(null);

  const isSuperAdmin = user?.roleKey === 'super_admin';

  useEffect(() => {
    apiFetch('/auth/me').then(setMe).catch(() => {});
  }, [apiFetch]);

  useEffect(() => {
    apiFetchWithMeta('/admin/donations?limit=1')
      .then(({ meta }) => setDonationsTotal(meta.total))
      .catch(() => setDonationsTotal(null));
    apiFetchWithMeta('/admin/forms?status=new&limit=1')
      .then(({ meta }) => setFormsNewTotal(meta.total))
      .catch(() => setFormsNewTotal(null));
  }, [apiFetchWithMeta]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiFetchWithMeta('/admin/users?limit=1')
      .then(({ meta }) => setUsersTotal(meta.total))
      .catch(() => setUsersTotal(null));
    apiFetch('/admin/audit-logs?limit=5')
      .then(setRecentAudit)
      .catch(() => setRecentAudit(null));
  }, [isSuperAdmin, apiFetch, apiFetchWithMeta]);

  return (
    // ADM-01: the dashboard was plain white-on-white (the cards below had
    // no background of their own, so they were visually indistinguishable
    // from the page behind them). min-h-full + bg-sky-mist gives the whole
    // scrollable dashboard area the same tinted backdrop the public site
    // already uses behind its own white cards; only this one page is
    // touched, and only existing, already-approved tokens are used.
    <div className="min-h-full bg-sky-mist">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
          <div className="flex items-center gap-3.5">
            <div
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-vyoma-blue font-sans text-sm font-bold text-white"
            >
              {getInitials(user?.name, user?.email)}
            </div>
            <div>
              <h1 className="font-display text-h2 font-bold leading-tight text-vyoma-blue-deep">Admin dashboard</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 font-sans text-sm text-charcoal/75">
                <span>
                  Signed in as <strong className="text-charcoal">{user?.name}</strong> ({user?.email})
                </span>
                <span className="inline-flex rounded-pill bg-soft-blue px-2.5 py-0.5 text-xs font-semibold text-vyoma-blue">
                  {user?.roleKey}
                </span>
                {me?.mfaEnabled && (
                  <span className="inline-flex rounded-pill bg-admin-success/10 px-2.5 py-0.5 text-xs font-semibold text-admin-success">
                    MFA enabled
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/profile"
              className="rounded-lg border border-[var(--border-subtle)] bg-white px-4 py-2 font-sans text-xs font-semibold text-charcoal transition-colors hover:bg-sky-mist/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
            >
              My Profile
            </Link>
            <Link
              href="/"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-xs font-semibold text-white shadow-sm transition-colors hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
            >
              View live site ↗
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isSuperAdmin && <MetricTile label="Total users" value={usersTotal} loading={usersTotal === null} href="/admin/users" hint="Manage admin accounts" />}
          <MetricTile
            label="Total donations"
            value={donationsTotal}
            loading={donationsTotal === null}
            href="/admin/donations/transactions"
            hint="Inspect verified transactions"
          />
          <MetricTile
            label="Forms needing attention"
            value={formsNewTotal}
            loading={formsNewTotal === null}
            href="/admin/forms"
            hint="Review new submissions"
          />
        </div>

        <div className="mt-6 rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-sans text-sm font-bold text-charcoal">Quick actions</h2>
            <span className="font-sans text-xs text-charcoal/70">Common CMS &amp; operations shortcuts</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-md border border-[var(--border-subtle)] bg-sky-mist/25 p-3.5 transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:bg-sky-mist/60 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div className="flex items-center justify-between font-sans text-sm font-bold text-vyoma-blue">
                  <span>{item.title}</span>
                  <span aria-hidden="true" className="transition-transform duration-[var(--duration-fast)] group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
                <p className="mt-1 font-sans text-xs leading-normal text-charcoal/75">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>

        {isSuperAdmin && (
          <div className="mt-6 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-sans text-sm font-bold text-charcoal">Recent audit activity</h2>
              <Link
                href="/admin/audit-logs"
                className="font-sans text-xs font-semibold text-vyoma-blue hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                View all →
              </Link>
            </div>
            {!recentAudit && <p className="font-sans text-sm text-charcoal/70">Loading…</p>}
            {recentAudit && !recentAudit.length && <p className="font-sans text-sm text-charcoal/70">No activity yet.</p>}
            <ul className="divide-y divide-[var(--border-subtle)]">
              {recentAudit?.map((entry) => (
                <li key={entry._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 font-sans text-sm text-charcoal">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-pill bg-sky-mist px-2.5 py-0.5 text-xs font-bold text-vyoma-blue">
                      {entry.action}
                    </span>
                    <span className="font-medium text-charcoal">{entry.actorEmail || 'system'}</span>
                  </div>
                  {/* Task 7D.12: same text-charcoal/60-on-white fix as MetricTile above. */}
                  <span className="text-xs text-charcoal/70">{new Date(entry.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <RequireAdminAuth>
      <DashboardContent />
    </RequireAdminAuth>
  );
}
