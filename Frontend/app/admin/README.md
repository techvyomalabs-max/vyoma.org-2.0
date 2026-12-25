# Admin Portal

The Admin Portal is implemented. This directory holds real routes, not a
reserved/future structure — every page listed below exists and is built.

## Routes

- `app/admin/login/page.js` — login (email/password, MFA verification, MFA
  enrollment).
- `app/admin/dashboard/page.js`
- Website Content editors — one structured editor per already-migrated page
  type: `app/admin/content/home`, `about`, `our-work`, `impact`,
  `credibility`, `join-us`, `donate`, `faq`, `contact`, `blog`
  (`app/admin/content/blog/page.js` + `blog/[id]/page.js`), `testimonials`,
  `events`, `gallery`, `newsletter`, `privacy`, `terms`.
- `app/admin/content/page.js` + `app/admin/content/[...type]/page.js` — a
  generic fallback editor for any content `type` that does not yet have its
  own structured editor above. `app/admin/content/page.js` explicitly
  excludes every already-migrated type from its list (see its own comment:
  "the old editor is a fallback, not a second workflow"), so a type is never
  editable in two different places at once.
- `app/admin/media/page.js`
- `app/admin/forms/page.js` + `app/admin/forms/[id]/page.js`
- `app/admin/donations/schemes/page.js`
- `app/admin/donations/transactions/page.js` + `transactions/[id]/page.js`
- `app/admin/redirects/page.js`
- `app/admin/settings/page.js`
- `app/admin/users/page.js` — Super Admin only.
- `app/admin/audit-logs/page.js` — Super Admin only.

## Authentication and route protection

There is deliberately **no** Next.js `middleware.js` gating `/admin` — see
`components/admin/RequireAdminAuth.jsx`'s own comment: the Backend's
HTTP-only refresh cookie lives on the Backend's own origin, which Edge
Middleware running on the Frontend's origin cannot see, so a
cookie-inspecting middleware would always (incorrectly) redirect to login.
Auth is instead client-side:

- `lib/AdminAuthContext.jsx` (`AdminAuthProvider`) holds the session: a
  short-lived access token kept only in memory (never localStorage/
  sessionStorage, cleared on reload), re-established on every page load via
  a silent `/auth/refresh` call against the existing HTTP-only cookie.
  Handles login, TOTP MFA verification, MFA enrollment, logout, an
  authenticated-fetch wrapper with one silent refresh-and-retry on a 401,
  and draft-mode preview links.
- `components/admin/RequireAdminAuth.jsx` is the actual route guard:
  redirects to `/admin/login` once the context resolves to
  `unauthenticated`. Used by pages that need it (e.g.
  `app/admin/content/page.js`).
- `app/admin/layout.js` wraps every `/admin/*` route in `AdminAuthProvider`
  + `ToastProvider` + `AdminShell`.
- `components/admin/AdminShell.jsx` renders the authenticated chrome
  (top bar, role-filtered sidebar nav) only once `status === 'authenticated'`
  — otherwise it renders `children` directly, which is what lets
  `/admin/login` render with no shell, with no path-based special-casing.
  Its own `NAV` array gates **Users** and **Audit Logs** to
  `roles: ['super_admin']` so a non-super-admin never even sees a nav entry
  that would just 403 — both are also enforced on the Backend
  (`requireRole('super_admin')`) regardless of what the Frontend shows.

Do not add a `middleware.js` for this without first re-reading
`RequireAdminAuth.jsx`'s comment above — the cross-origin cookie problem it
describes still applies.

## Department administrator screens

Department roles (`finance_admin`, `marketing_admin`, `hr_admin`,
`blog_editor`) use the same login, session and shell as core administrators.

- **Effective permissions.** `lib/AdminAuthContext.jsx` loads `GET /auth/me`
  after every session is established (sign-in, MFA, page load, silent
  refresh) and exposes `profile` (`roleKey`, `department`, effective
  `permissions`). These decide only what is shown. Every API authorises on
  the server, and the frontend never infers a permission from a role name.
- **Navigation.**
  - Department sessions get a department sidebar built from
    `lib/adminAccess.js` (`DEPARTMENT_SCREENS`), each entry shown only with
    the permission its API needs. With the active dashboard-only cap, that
    is the overview (plus Marketing's not-connected analytics page).
  - Core administrators keep the existing sidebar. Super Admin also gets a
    "Departments" group (the four dashboards and approval requests). Admin
    gets nothing new.
- **Direct URL protection.** `components/admin/RouteAccessGate.jsx` wraps
  every `/admin` page and applies `routeAccess()`.
  - Department sessions are confined to their own permitted screens.
  - `/admin` and `/admin/dashboard` redirect to their department overview.
  - Sign-in and password pages are never gated, so the login page keeps
    its state while it shows one-time MFA recovery codes.
- **Routes.**
  - `/admin/departments/[department]` (overview) and its screens:
    `transactions`, `transactions/[id]`, `schemes`, `enquiries`, `content`,
    `media`, `settings`, `approvals`, `exports`, `analytics`.
  - `/admin/approvals` and `/admin/approvals/[id]` (Super Admin review).
  - The Blog Editor uses the existing `/admin/content/blog` editor.
- **Switched off.** When department access is inactive on the server
  (`DEPARTMENT_ACCESS_INACTIVE`), the session ends with a notice on the
  login page and is never retried.
- **CMS revision tokens (CMS-003).**
  - `lib/useContentEditor.js` (core) and `lib/useSectionEditor.js`
    (department) send `baseRevision` and adopt the returned token.
  - A conflict keeps the edits on screen and is never retried
    automatically.
  - Restore sends the exact reviewed confirmation token, never a boolean.

## Offline verification build (no external services)

The production build normally downloads the site fonts from Google Fonts
(`next/font/google` in `app/layout.js`). The typography is not changed for
verification. Instead, Next.js's own font mock hook is used, with the
Webpack build. Turbopack's mock mode still fetches font files, so it cannot
build offline.

```
NEXT_TELEMETRY_DISABLED=1 \
NEXT_FONT_GOOGLE_MOCKED_RESPONSES=<path to a module mapping each Google Fonts CSS URL to placeholder CSS> \
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:<unused port>/api/v1 \
npx next build --webpack
```

- **Never deploy the output.** It contains placeholder fonts. Delete `.next`
  afterwards.
- **Release build.** The deployable build (`next build`, Turbopack) still needs
  an approved build environment with network access to `fonts.googleapis.com`
  and `fonts.gstatic.com`.
