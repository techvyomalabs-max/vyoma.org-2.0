import { redirect } from 'next/navigation';

// Audit Reports has been withdrawn from the public website (see
// HIDDEN_CREDIBILITY_PATHS in lib/navConfig.js). The AUDIT_REPORTS_ITEMS
// CMS content and its admin editor are preserved unchanged; this route only
// stops rendering an empty public shell and sends any old link or bookmark
// to the Credibility overview instead of a 404. The primary HTTP 307 lives
// in next.config.mjs's redirects(); this redirect() is the fallback should
// that rule ever be removed. Temporary on purpose so the page can be
// restored without browsers having cached a permanent redirect.
//
// Kept request-time so behaviour matches every other Credibility route
// (Task 7R.1 build-time resilience convention).
export const dynamic = 'force-dynamic';

export const metadata = {
  robots: { index: false, follow: true },
};

export default function AuditReportsPage() {
  redirect('/credibility');
}
