import { PageLoadingSkeleton } from '@/components/common/PageLoadingSkeleton';

// PERF-02 — Next.js's own route-level loading convention: shown
// automatically while any page in this route group is still doing its
// server-side data fetch (every public page is `dynamic = 'force-dynamic'`
// and fetches before first paint -- there is no client-side fetch to add a
// component-level skeleton to instead). The Header/Footer in
// app/(public)/layout.js stay mounted and visible around this; only the
// page content area is replaced, and only until that page's own render
// resolves to its real success/empty/error state -- this can never show
// indefinitely, and is never shown again once the real page has rendered.
export default function PublicLoading() {
  return <PageLoadingSkeleton />;
}
