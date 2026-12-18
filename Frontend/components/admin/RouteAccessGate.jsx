'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { gateDecision, homePathFor } from '@/lib/adminAccess';

// Direct-URL protection for every /admin route, based on the effective
// session profile (GET /auth/me). Unauthenticated states pass straight
// through (login, password reset, and RequireAdminAuth's own redirect keep
// working exactly as before). This is a DISPLAY guard only: every API the
// page calls is authorised on the server regardless of what is shown here.
export function AccessDenied({ homeHref }) {
  return (
    <div className="mx-auto mt-16 max-w-lg px-4" role="alert">
      <div className="rounded-md border border-[var(--border-subtle)] bg-white p-6 shadow-card">
        <h1 className="font-display text-xl font-bold text-vyoma-blue-darker">You do not have access to this page</h1>
        <p className="mt-2 font-sans text-sm text-charcoal/80">
          Your role does not include this area. If you believe you need it, ask a Super Admin.
        </p>
        <Link
          href={homeHref}
          className="mt-4 inline-flex rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
        >
          Go to my dashboard
        </Link>
      </div>
    </div>
  );
}

// Sign-in and password pages are never gated: the login page must keep its
// own state (e.g. one-time MFA recovery codes shown while the session is
// already authenticated) -- swapping it for a loading screen would unmount it.
export const UNGATED_PATHS = Object.freeze(['/admin/login', '/admin/forgot-password', '/admin/reset-password']);

export function RouteAccessGate({ children }) {
  const { status, user, profile, profileStatus, reloadProfile } = useAdminAuth();
  const pathname = usePathname();
  const router = useRouter();
  // A profile that still belongs to a previous account (signing in as
  // someone else) counts as not loaded: nothing of the page is rendered, so
  // it makes no request, until this account's own profile has arrived.
  const decision = gateDecision({ status, pathname, profile, profileStatus, user, ungatedPaths: UNGATED_PATHS });

  useEffect(() => {
    if (decision.kind === 'redirect' && decision.redirect !== pathname) router.replace(decision.redirect);
  }, [decision.kind, decision.redirect, pathname, router]);

  if (decision.kind === 'pass') return children;
  if (decision.kind === 'error') {
    return (
      <div className="mx-auto mt-16 max-w-lg px-4" role="alert">
        <div className="rounded-md border border-admin-destructive/30 bg-red-50 p-5 font-sans text-sm text-admin-destructive">
          Your access details could not be loaded.
          <button
            type="button"
            onClick={reloadProfile}
            className="ml-3 rounded-md border border-admin-destructive/40 px-3 py-1 font-semibold hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-admin-destructive"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (decision.kind === 'checking') {
    return (
      <div className="px-8 py-16 text-center font-sans text-sm text-charcoal/75" aria-busy="true">
        Checking your access…
      </div>
    );
  }
  if (decision.kind === 'redirect') return null; // redirect effect above is in flight
  if (decision.kind === 'denied') return <AccessDenied homeHref={homePathFor(profile)} />;
  return children;
}
