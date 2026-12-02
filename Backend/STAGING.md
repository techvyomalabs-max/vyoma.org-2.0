# Staging environment setup

This documents what's needed to point this Backend at a real staging
MongoDB, AWS S3 bucket, SMTP provider, and Razorpay account. It does not
create or contain any real credentials — every value below is a variable
name only.

## NODE_ENV — required, and the foundation for every other safeguard below

`NODE_ENV` must be set explicitly to exactly one of `development`, `staging`,
or `production`. **A staging or production deployment configuration must
explicitly set `NODE_ENV`** — there is no fallback default for a missing or
unrecognized value. This is validated at the very first line of
configuration loading, before anything else in the application runs
(`resolveNodeEnv()` in `src/config/env.js`), so a misconfigured `NODE_ENV`
fails loudly and immediately rather than letting the server boot in an
unintended mode.

This matters because every other safeguard documented below (the persistent
MongoDB requirement, the production JWT-secret requirement, and mock-content
seeding restrictions) is gated on `NODE_ENV`. Previously, an unset `NODE_ENV`
silently defaulted to `development`, meaning the single, ordinary mistake of
forgetting to set `NODE_ENV` in a staging/production deployment bypassed all
three of those protections at once. There is no longer any such default.

The only exception is a narrow, explicit, local-development-only opt-in:
setting `ALLOW_LOCAL_DEV_DEFAULTS=true` allows `NODE_ENV` to be left unset,
resolving it to `development`. This opt-in:
- Has no effect whatsoever once `NODE_ENV` is set to anything, valid or not
  — it can never override an explicit `staging`/`production` mode, and it
  never rescues an invalid `NODE_ENV` value.
- Must never be set in a staging or production environment — those must
  always declare `NODE_ENV` explicitly instead.

## Required environment variables, by service

### MongoDB
- `MONGODB_URI` — a real connection string (e.g. MongoDB Atlas). **Required**
  outside local development: staging and production both require a real,
  persistent MongoDB. Leaving this unset (or blank/whitespace-only) falls
  back to an ephemeral in-memory MongoDB in local development only — in any
  other environment (`NODE_ENV` anything other than `development`), this is
  a **fatal startup configuration error**: the server refuses to boot rather
  than silently running on in-memory storage that would lose all data on the
  next restart.
- `ALLOW_MOCK_CONTENT_SEED` — optional. See "First-boot checklist" below.
  **Mock-content seeding is always disabled in production**, regardless of
  this variable; staging seeding requires explicit opt-in.

### AWS S3 (media uploads)
- `AWS_REGION`
- `AWS_S3_BUCKET`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`

The bucket must additionally be configured (outside this codebase, via the
AWS console/CLI) to allow public `s3:GetObject` reads on the `media/*`
prefix — uploaded objects are served via their direct S3 URL, with no
signed URLs or CloudFront in front of them today.

### SMTP (email)
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`

All five must be set for the mailer to attempt a real send (see
`isSmtpConfigured()` in `src/config/env.js`); if any one is missing, every
email-sending feature (contact-form notifications, forgot-password,
donation receipts) logs the message instead of sending it; the underlying
request/payment still succeeds either way.

### Razorpay — Backend
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

### Razorpay — Frontend
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` — the same key ID as `RAZORPAY_KEY_ID`
  above, exposed to the browser (this is Razorpay's public checkout key, not
  a secret). Easy to forget: without it, the donation checkout modal never
  opens, even with a fully configured Backend. Also requires
  `NEXT_PUBLIC_API_BASE_URL` to be set to the staging Backend's URL, or the
  Frontend falls back to its local mock-data mode for donations/content.

### JWT authentication
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `JWT_ACCESS_TTL` (optional, defaults to `15m`)
- `JWT_REFRESH_TTL_DAYS` (optional, defaults to `30`)
- `JWT_MFA_TTL` (optional, defaults to `5m`)
- `MFA_ISSUER` (optional, defaults to `Vyoma.org Admin`)

`JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` **must** be set in any environment
where `NODE_ENV=production` — the server refuses to boot otherwise, to
avoid ever signing tokens with the dev-insecure default secrets.

### CMS preview
- `PREVIEW_SECRET` — must match the Frontend's `DRAFT_MODE_SECRET` exactly
  (same value, two names). Gates the "Preview draft" links in the admin CMS.
  Internal to this project, not a third-party credential.

### Initial administrator bootstrap
- `BOOTSTRAP_ADMIN_NAME`
- `BOOTSTRAP_ADMIN_EMAIL`
- `BOOTSTRAP_ADMIN_PASSWORD`

Only needed for the very first boot against a database with zero existing
Super Admin accounts (`scripts/bootstrapAuth.js`, also run automatically by
`src/server.js` on every boot — it no-ops once a Super Admin already
exists). Unset these again once the first Super Admin account is confirmed
working; there is deliberately no other way to create the first account.

## Staging vs. production credentials

Every credential above should be **provisioned separately per environment**
— staging must never share real Razorpay live-mode keys, a production SMTP
sender identity, or the production MongoDB/S3 bucket with any other
environment:

- **Razorpay**: use **test-mode** keys for staging (`rzp_test_...`), never
  live-mode keys. Test-mode payments never move real money and use
  Razorpay's documented test card/UPI numbers.
- **MongoDB**: a separate staging Atlas cluster (or separate database within
  a shared cluster), never the production database.
- **AWS S3**: a separate staging bucket, so staging uploads/deletes can
  never affect production media.
- **SMTP**: either a separate sending identity/domain for staging, or a
  provider's sandbox mode, so staging emails are clearly distinguishable
  from production ones (and ideally can't reach real donors/contacts by
  accident).

## First-boot checklist for a new staging database

1. Confirm `NODE_ENV` is explicitly set to `staging` (or `production`, for a
   production deployment) in the deployment's own configuration — not left
   unset, and never paired with `ALLOW_LOCAL_DEV_DEFAULTS`. If this is
   wrong, every check below behaves differently than intended.
3. Confirm `MONGODB_URI` is set to a real, non-blank connection string
   pointing at the intended staging cluster/database — double-check the
   hostname and database name, not just that a value is set. If it's
   missing, empty, or whitespace-only, the server will refuse to boot with
   a clear startup error rather than silently falling back to in-memory
   storage — this is expected, intentional behavior outside local
   development, not a bug to work around.
4. Decide the mock-content question **before** the server's first boot
   against that database:
   - If staging should start from the Frontend's existing placeholder
     mock content (fastest path to a working demo), explicitly set
     `ALLOW_MOCK_CONTENT_SEED=true`. This only works when `NODE_ENV` is
     **not** `production` — production never auto-seeds mock content,
     with no override, regardless of this variable.
   - If staging should start from hand-curated content instead, leave
     `ALLOW_MOCK_CONTENT_SEED` unset (or explicitly `false`) — the server
     will boot against the empty database without auto-seeding, and
     content can then be entered through the admin CMS or a separate,
     reviewed import.
   - Either way, `scripts/runSeed.js` is idempotent and safe to run by hand
     later if the mock dataset is wanted after the fact.
5. Set `BOOTSTRAP_ADMIN_NAME`/`EMAIL`/`PASSWORD`, boot the server once, log
   in as that Super Admin, then unset those three variables again.
6. Confirm the auth role seed ran (`super_admin`/`admin` roles present) —
   this happens automatically and independently of the content-seed
   decision above.
7. Verify AWS S3, SMTP, and Razorpay are each either fully configured or
   cleanly reporting "not configured" (503/clear error) rather than
   crashing — all three adapters are designed to fail this way by default.

## Summary of guarantees

- `NODE_ENV` must be explicitly `development`, `staging`, or `production` —
  an unset or unrecognized value is a **fatal startup configuration error**,
  validated before anything else in the application runs. The only
  exception is the local-only `ALLOW_LOCAL_DEV_DEFAULTS=true` opt-in, which
  has no effect once `NODE_ENV` is set to anything at all.
- Staging and production both **require** a real, persistent `MONGODB_URI`.
- A missing, empty, or whitespace-only `MONGODB_URI` outside local
  development is a **fatal startup configuration error** — the server
  refuses to boot, and never starts an in-memory MongoDB instance in that
  case.
- The in-memory MongoDB fallback exists **only** for local development
  (`NODE_ENV=development`).
- `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` **must** be set whenever
  `NODE_ENV=production` — the server refuses to boot otherwise, to avoid
  ever signing tokens with the dev-insecure default secrets. Because
  `NODE_ENV` can no longer be silently unset, this check can no longer be
  bypassed by forgetting to set `NODE_ENV` in a production deployment.
- Mock-content seeding is **always disabled in production**
  (`NODE_ENV=production`), with no override — `ALLOW_MOCK_CONTENT_SEED=true`
  has no effect there.
- Staging mock-content seeding requires **explicit opt-in**
  (`ALLOW_MOCK_CONTENT_SEED=true`) — it is disabled by default there too.

## WordPress migration scripts — staging safety

`scripts/wordpress/import/` contains one-off WordPress→MongoDB content
migration scripts (`batch1-import.mjs` and others). Several of these
perform real, unconditional `deleteMany()` calls once run with `--commit`,
scoped by slug/name lists but still destructive against whatever database
`MONGODB_URI` happens to point at when they run.

**These scripts must never be run against a staging (or production)
database without all of the following:**
- Explicit, separate approval for that specific run (not implied by an
  earlier approval of a different script or a different environment).
- Verified confirmation of exactly which database `MONGODB_URI` currently
  points at, immediately before running — not assumed from memory.
- A fresh, verified-restorable backup of that database taken immediately
  beforehand (see below).

## Known accepted risk: CSV/spreadsheet upload formula content (pending security-owner sign-off)

CSV, XLSX, and XLS files uploaded through the admin Media module
(`media.admin.controller.js`) are stored and served as opaque files,
preserved byte-for-byte — the same as every other upload type (PDF/DOCX).
Upload is restricted to authenticated administrators holding the
`media:write` permission; nothing parses, validates, or rewrites the
content of these files.

One consequence: a CSV/XLSX/XLS file may contain active spreadsheet
formulas (or macros, for XLS/XLSX), and this pipeline never strips or
escapes them. `Content-Disposition: attachment` (already set on these
uploads — see `buildContentDisposition()` in `s3.adapter.js`) only forces
a browser "Save As" instead of an inline render; **it does not neutralize
spreadsheet formulas or macros**, which still execute normally once the
downloaded file is opened in a spreadsheet application. Some of these
files (Credibility/Resources page attachments) are downloadable by any
public site visitor, so a malicious or compromised administrator account
could distribute a file that triggers formula/macro execution in a
visitor's own spreadsheet application when opened.

This is being recorded as a **documented, pending risk acceptance**, not
fixed in code: the only code-level mitigation (parsing and rewriting CSV
cell content) risks corrupting legitimate uploads that intentionally
contain real formulas, and no equivalent mitigation exists today for the
same (and larger) macro risk already present in `.xlsx`/`.xls`/`.docx`
uploads. The controlling safeguard is the `media:write` permission
boundary itself, not file-content sanitization. See Phase 1, Task 2 (CSV
Formula-Injection Review) for the full analysis.

**Requires explicit security-owner acceptance of this risk before
production launch.**

## MongoDB backup/restore (Task 7P — tooling now exists)

**Update (Task 7P):** reusable wrapper scripts around the real `mongodump`/
`mongorestore` CLI tools now exist at `Backend/scripts/backup/` —
`backupDatabase.mjs` and `restoreDatabase.mjs`. See
`Backend/scripts/backup/README.md` for the full runbook (usage, flags,
safety guarantees, and the disposable-database test results proving they
work end-to-end, including a real cross-database restore). Summary of what
they add on top of the raw tools:

- Both refuse outright (before any connection is attempted) if the given
  URI resolves to this project's one protected database name
  (`vyoma_migration_dryrun`).
- Both default to a dry-run/validation-only mode — nothing is spawned
  without an explicit `--commit`.
- Restore additionally requires `--confirm-restore` (on top of `--commit`),
  and a third flag (`--i-understand-this-is-production`) whenever
  `NODE_ENV=production` — a single flag or typo is never enough to trigger
  a restore.
- Neither script ever logs the real connection string, under any flag or
  failure path.
- Backups are timestamped per run, so a later run never overwrites an
  earlier backup of the same database.

For MongoDB Atlas specifically, Atlas's own built-in continuous/scheduled
backup feature remains the recommended complement to these scripts, where
available on the cluster tier in use — these scripts are the documented
fallback/on-demand path, not a replacement for Atlas's own backups.

These scripts have been tested only against disposable
`mongodb-memory-server` instances (see their own README) — never against
`vyoma_migration_dryrun` or any other real/persistent database. Before any
real staging/production use, confirm the target `MONGODB_URI` as carefully
as before any destructive migration run (see above).

## Permanent data-preservation and credential-handling rules (Mandatory Project Safety Requirement)

These rules are permanent for the remainder of this project's
development, QA, and AWS migration — not specific to any one incident.

- **Never type a real database password in plaintext into a terminal
  command, script argument, or committed file.** Every operator-facing
  wrapper that needs a real credential reads it via `Read-Host
  -AsSecureString`, converts it only in-memory for the single connection
  string it builds, URL-encodes it (`[uri]::EscapeDataString(...)`), and
  clears the plaintext variable immediately after use (see
  `Backend/.migration-data/freshBackupAndDbLevelBaselineCommit.ps1` and
  `Backend/.migration-data/donationSchemeImagesCommit.ps1` for the
  established pattern). No script ever logs a connection string — only the
  resolved database name and cluster host.
- **Exact-target enforcement, not substring/allowlist-adjacent matching.**
  Every tool that connects to or backs up a real database must confirm
  both the exact cluster host (`vyoma-test-cluster.ctnt2ww.mongodb.net`)
  and the exact database name (`vyoma_2_0_test`) before doing anything
  else, and must refuse outright (before any connection) if either does
  not match exactly. `vyoma_migration_dryrun` remains permanently
  protected and is never a valid target for anything.
- **A fresh full backup + a DB-level integrity baseline, together, before
  trusting a backup.** `Backend/scripts/backup/backupDatabase.mjs
  --commit` and `Backend/scripts/verify/dataIntegrityBaselineDbLevel.mjs
  --from-backup <restorePath>` are meant to be run together (see
  `Backend/.migration-data/freshBackupAndDbLevelBaselineCommit.ps1` for
  the combined operator workflow) — the baseline step derives everything
  it can directly from the backup's own `.bson`/`.metadata.json` files, so
  it never needs a second live database connection. See `ROLLBACK.md` §10
  for when this is required.
- **Evidence directories are unique, timestamped, and never overwritten.**
  All backup/baseline/migration evidence lives under
  `E:\vyoma-migration-backups\` in its own fresh, timestamped
  subdirectory per run. No tool in this project ever overwrites an
  existing backup or evidence file.
- **Independent backup copy, with full verification.** Periodically (and
  always before any action that could put the primary evidence location
  at risk), copy the full `E:\vyoma-migration-backups\` directory to a
  second, independent secure location, then verify the copy by
  recomputing the SHA256 of every file (backups already record expected
  hashes in their own `BACKUP_COMPLETE.json`/baseline manifests) and
  confirming an exact match against the original before treating the copy
  as trustworthy. A single-location backup is not considered durable.
- **`https://vyoma.org`, the original live WordPress site, remains
  permanently read-only.** No tool, script, or manual action in this
  project ever writes to it, under any circumstance.
- **Keep Vyoma.org 2.0 and DSG 2.0 completely separate.** No tool, script,
  credential, or data in this repository is ever shared with, or applied
  to, DSG 2.0.

### Verified restore drill and independent copy (2026-12-02)

The full workflow above has been exercised for real, once, into
`vyoma_2_0_test_restore_check` only (never `vyoma_2_0_test`): fresh full
backup → DB-level baseline → preservation backup → pre-restore live
comparison → restore (158/158 documents, 0 failures) → post-restore
verification (exact match) → independent encrypted USB copy. See
`ROLLBACK.md` §11 for the full evidence summary, including:

- **Public-API verification is not the same thing as DB-level
  verification.** This drill's "original database unchanged" check used
  the public-API baseline tool (`dataIntegrityBaseline.mjs`), which only
  sees what the public API itself serves. It cannot see collections with
  no public route (`users`, `formsubmissions`, `auditlogs`, etc.) — for
  that, use `dataIntegrityBaselineDbLevel.mjs` (§ above). Both exist for a
  reason; neither substitutes for the other.
- `secureUsbArchiveCopy.ps1`'s one disclosed limitation: the archive
  password is passed as a literal 7-Zip CLI argument (briefly visible to
  a local process-list inspection) because 7-Zip's CLI has no working
  alternative — two were tried and failed (see that script's own
  comments). Use a long, one-time password for this purpose only.

## CI installation blocker — RESOLVED on this branch (2026-12-02)

**Update:** the `npm ci` installation failure described below is now
**fixed on `bug-fixing`** via `Backend/.npmrc` (`onnxruntime-node-install-
cuda=skip`), cherry-picked from the verified fix already merged to `main`
(commit `02e533335d8909a086ae8b2f70aa12f08d91945b`, PR #4, merged at
`f4d8d18a1562bc054f8c5921523d7680df8ea668`) — only that single-file,
single-line change was brought over, not the rest of `main`. **This
resolves the install step only.** It does NOT, by itself, mean CI is
green — see "remaining, separate issue" below: `npm ci` succeeding just
means the real test suite now runs at all in CI, which is what surfaces
the pre-existing test failures that were previously hidden behind the
install failure.

**Root cause (confirmed from the job's own failure log):** a transitive
dependency, `onnxruntime-node`, has a `postinstall` script that tries to
download a prebuilt binary from
`https://github.com/microsoft/onnxruntime/releases/download/v1.17.3/onnxruntime-linux-x64-gpu-1.17.3.tgz`
and gets `404 Not Found` — that specific GitHub release asset is gone
upstream. This reproduced identically on commits going back to at least
2026-12-01 on this branch, confirming it was a pre-existing, environmental/
upstream issue, never caused by any commit made during this engagement.
The CPU runtime actually used for background removal is already bundled in
the package — skipping the CUDA-specific download changes nothing at
runtime.

**Remaining, separate issue: pre-existing test failures (not an install
problem).** Local backend test results from before this fix stand as the
baseline: most recent full local run (`node --test` against
`src/**/*.test.js`, in-memory MongoDB, no live services contacted):
**1793 total, 1786 passed, 6 failed, 1 skipped**. These 6 failures are
**unrelated to mail/Gmail/CI work** (confirmed by re-running with the
Gmail changes stashed out and seeing the identical 6 failures) and are
**separate from, and not fixed by,** the `.npmrc` change above — expect
CI to now run the full suite and surface these same (or a very similar)
set of failures as real `not ok` test results, not an install error. The 1
skip is a single intentional guard in `blogImageManifest.integrity.test.js`
that skips when a real production image-URL-map file already exists
locally — not a gap.

The subsequent targeted Gmail API correction (STEP 7, same day) added one
test, bringing the **Gmail-specific suite
(`src/services/gmailApiMailer.test.js`)** alone to **19/19 passed** — this
is a targeted-file count, not a new full-suite run; the 1793/1786/6/1
full-suite figures above predate it and were not re-verified by re-running
the entire suite in that correction.
