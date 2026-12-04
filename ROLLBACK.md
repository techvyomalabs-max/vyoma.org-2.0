# Deployment rollback runbook

Task 7P, Part C. This is a documentation-only runbook — no deployment or
rollback has been executed to produce it. It describes the procedure to
follow when a future real deployment needs to be rolled back. It assumes
the hosting architecture proposed in `Frontend/HOSTING.md` (Vercel or a
Node-capable host) and the Backend hosting already implied by
`Backend/STAGING.md`.

## 1. Pre-deployment backup requirement

**No deployment may proceed without a fresh database backup taken
immediately before it.** Use `Backend/scripts/backup/backupDatabase.mjs`
(see `Backend/scripts/backup/README.md` for full usage) against the real
target database, in `--commit` mode, and confirm the backup completed
(correct `.bson` files present under the printed restorable path) before
continuing. Record the backup's path and timestamp alongside the release
being deployed (see §2). Without this, §5 (database recovery) has nothing
to roll back to.

This runbook's own backup tooling has only ever been exercised against
disposable `mongodb-memory-server` databases (Task 7P, Part B) — never
against `vyoma_migration_dryrun` or any other protected/real database.
Running it for real, for the first time, against a real staging/production
database is itself part of go-live readiness, not something this task
performs.

### Automatic deploys (added 2026-12-04 — manager approval requested)

Merges to `main` are deployed automatically to the Lightsail server — staging
or production — once CI passes (`.github/workflows/deploy-lightsail.yml` →
`deploy/lightsail/ci-deploy.sh` → `deploy/lightsail/deploy.sh`). The
"fresh backup immediately before deploying" rule above still applies, and is
met automatically:

- `deploy.sh` (with `BACKUP_REF=auto`) runs
  `Backend/scripts/backup/backupDatabase.mjs --commit` on the server **after
  the new release is built and immediately before the live release is
  switched**. If the backup fails for any reason, the deploy stops and the
  live site is left unchanged.
- The backup lands in a fresh timestamped folder under `~/vyoma/backups/` on
  the server (newest 10 kept); its path is recorded with the SHA, the
  previous SHA and the GitHub Actions run in `~/vyoma/deploys.log` (§2).
- The same guards as a manual backup apply: the protected database is
  refused, only the allow-listed database is backed up, the dump is
  verified, and the connection string is never printed.

Limits of this exception:

- These backups live **on the server itself**, so they are not the
  independent backup copy required by §10 / `Backend/STAGING.md`. Keep
  Lightsail automatic snapshots on, and copy a recent backup off the server
  (to `E:\vyoma-migration-backups\`) on a regular schedule and before any
  risky release.
- Deploys (automatic or manual) **never run data migration scripts** (§6).
  When a release needs one, run it manually, with a fresh, independently
  copied backup, per `Backend/STAGING.md` — and consider pausing the deploy
  workflow until it has run.

## 2. Release / version identification

Before deploying, record:

- The exact git commit SHA being deployed (`git rev-parse HEAD`).
- The previous commit SHA currently live in the target environment (the
  rollback target if something goes wrong).
- The database backup path/timestamp taken in §1.
- Whether this release includes a data migration (see §6) — if so, name
  the migration script and whether it has a documented reverse operation.

A simple convention: tag the deployed commit (e.g. `git tag
deploy-2026-11-06-1` ) so "what was live before" is always one `git
describe`/tag lookup away, not a guess from memory or chat history.

## 3. Frontend rollback

Depends on the hosting platform chosen (per `Frontend/HOSTING.md`,
proposed, not yet approved):

- **Vercel**: redeploy the previous known-good deployment via the Vercel
  dashboard's "Instant Rollback" / "Promote to Production" action on the
  prior deployment, or re-run `vercel --prod` against the previous commit
  SHA. No build step is required for Instant Rollback — Vercel keeps prior
  built deployments available.
- **Node-capable host + reverse proxy**: re-deploy the previous commit SHA
  (`git checkout <previous-sha>`, rebuild with `npm run build`, restart the
  process manager). This path requires a working build step to exist
  (not yet built in this repo — see `Frontend/HOSTING.md`'s "Deployment
  configuration needed" row) and is therefore slower than Vercel's
  instant rollback.

In both cases: rolling back the Frontend alone does **not** roll back the
Backend or the database — check whether the Frontend's previous version is
still API-compatible with whatever Backend version is currently live
before rolling back only one side.

## 4. Backend rollback

- Re-deploy the previous commit SHA to the Backend's hosting target
  (exact mechanism depends on infrastructure not yet provisioned — e.g. a
  process manager restart, a container redeploy, or a PaaS rollback
  action).
- Restart the process/service and re-check `/api/v1/health` (liveness) and
  `/api/v1/ready` (DB-aware readiness) immediately after restart — both
  already exist in `Backend/src/app.js` and require no new code.
- If the previous Backend version expects a database schema/shape that the
  current (rolled-forward) database no longer has — e.g. a field removed
  by a migration that ran as part of the bad release — Backend rollback
  alone is insufficient; see §5.

## 5. Database recovery decision points

Database state is the highest-risk part of any rollback — unlike
code, it cannot simply be "re-deployed." Decide explicitly, in this order:

1. **Did the bad release include a data migration?** If no, a code-only
   rollback (§3/§4) is sufficient; skip to §7.
2. **If yes, does the migration have a documented, tested reverse
   operation?** (Per §6, this project's migration tooling is a one-way,
   WordPress-source `--commit`-gated import; it does not currently define
   reverse/down migrations.) If a reverse operation exists and has been
   tested, run it before declaring the rollback complete.
3. **If no reverse operation exists**, the decision is between:
   - **Restore the pre-deployment backup** (§1) via
     `Backend/scripts/backup/restoreDatabase.mjs`, accepting the loss of
     any legitimate writes (e.g. new donations, new form submissions, new
     CMS edits) made between the backup and the rollback decision, or
   - **Roll forward with a hand-written fix** instead of rolling back the
     database, if the volume of legitimate interim writes makes data loss
     unacceptable.
   This is a judgment call requiring sign-off from whoever owns the
   incident (see §9) — it is not something to decide unilaterally under
   pressure.
4. **If a restore is chosen**: it is a destructive, production action and
   must follow every one of `restoreDatabase.mjs`'s required
   confirmations (`--commit`, `--confirm-restore`, and
   `--i-understand-this-is-production` since this is, by definition, a
   production target) — these three flags exist specifically to prevent a
   rollback-under-pressure from becoming a second incident. Restore into
   the real target only after the specific restorable directory (inner,
   not outer — see the backup README's "Known pitfall" section) has been
   confirmed.

## 6. Migration rollback limitations

This project's WordPress→MERN migration scripts (referenced in
`Backend/STAGING.md`) are one-directional importers, gated by
`--commit`, with no corresponding "undo" operation built or tested. This
means:

- A migration cannot be "rolled back" in the way a reversible schema
  migration framework (e.g. one with `up`/`down` pairs) can.
- The only reliable undo for a migration-related incident is a full
  database restore from the pre-migration backup (§5, option 3), not a
  partial/targeted fix — accept the resulting loss of any writes made
  since that backup, or roll forward with a manual, incident-specific fix
  instead.
- This is a real limitation of the current tooling, not an oversight in
  this runbook — closing it (e.g. building reverse migrations) would be a
  separate, larger engineering task and is out of scope for Task 7P.

## 7. Health-check verification (after any rollback)

- Backend: `GET /api/v1/health` returns success (liveness — process is up)
  and `GET /api/v1/ready` returns success (readiness — `mongoose.connection.readyState`
  indicates a live DB connection). Both already exist; no new tooling
  needed.
- Frontend: confirm the homepage and at least one CMS-backed page
  (e.g. About) render with live data, not an error state or stale cached
  content.
- Confirm `NEXT_PUBLIC_API_BASE_URL` (Frontend) and `NODE_ENV`/`MONGODB_URI`/
  CORS origin (Backend) are all still correctly set after rollback — a
  rollback that silently reverts an environment variable change is a
  common cause of a "successful" rollback that is still broken.

## 8. Post-rollback smoke testing

At minimum, manually verify (per Task 7O's deployment checklist):

- Public page load (any CMS-backed page) with correct, live content.
- Admin login (and MFA for a `super_admin` account, per the mandatory-MFA
  design already in place).
- One CMS read/write round-trip (e.g. view the content list in
  `/admin`).
- One form submission (Contact or similar) — confirm it is stored, not
  silently dropped.
- Donation flow up to (but not including, unless a disposable/test
  Razorpay key is configured) real payment submission — confirm no
  fabricated "success" state is ever shown (per Task 7L's mock-data-safety
  work: this is specifically guarded against in production regardless of
  rollback).
- `/api/v1/health` and `/api/v1/ready` both green.

## 9. Incident escalation and approval

- Any production rollback is an incident-response action, not a routine
  deployment step — it should be visible to whoever owns the
  production environment, not performed silently.
- The database-recovery decision in §5 (restore vs. roll-forward) requires
  explicit sign-off before executing a restore, given the unrecoverable
  data loss a restore can cause.
- After a rollback, record: what triggered it, which of §3/§4/§5 were
  used, what data (if any) was lost per §5's decision, and the corrected
  forward plan — this project does not yet have a formal incident log
  location; until one exists, record this in whatever the team's existing
  issue tracker or written record is.

## 10. Permanent data-preservation requirements (Mandatory Project Safety Requirement)

These rules are permanent and apply to every future rollback, restore
drill, or database-targeting operation for the remainder of this
project's development, QA, and AWS migration — not just the incident that
first prompted them.

1. **Fresh backup before any restore.** Never restore from, or treat as
   trustworthy, a backup older than the most recent one available. Before
   any restore (including into the restricted
   `vyoma_2_0_test_restore_check` database), take a fresh full backup via
   `Backend/scripts/backup/backupDatabase.mjs --commit` and confirm it via
   its own `BACKUP_COMPLETE.json` manifest and structural verification
   (see `Backend/STAGING.md`'s backup/restore section) before relying on
   it.
2. **DB-level integrity baseline after every fresh backup.** Immediately
   after a fresh full backup, capture a DB-level baseline with
   `Backend/scripts/verify/dataIntegrityBaselineDbLevel.mjs --from-backup
   <restorePath>` (derives directly from the backup's own files, no extra
   live connection) and compare it (`--compare`) against the most recent
   prior baseline. Any unapproved finding (a missing document, an
   unexpected content-hash change, an index/options discrepancy) must be
   reviewed and explicitly accounted for — via an `--approved-changes`
   allowlist — before that backup is used as a restore/rollback source.
3. **Preserve the restore-check database before replacing it.** The
   existing `vyoma_2_0_test_restore_check` database must be preserved
   (`restoreCheckPreservationBackup.mjs`) before any future authorized
   restore drill replaces its contents.
4. **The original live WordPress site remains permanently read-only.**
   `https://vyoma.org` is never a rollback or migration target of any
   kind, under any circumstance, for the life of this project.
5. **Independent backup copy.** A single-location backup (even one under
   `E:\vyoma-migration-backups\`) is not considered durable on its own.
   See `Backend/STAGING.md` for the independent secure-copy procedure
   (copy + full SHA256 verification of the copy against the original).

## 11. Verified restore drill and independent backup evidence (2026-12-02)

The restore procedure described in §5/§6 and the backup/baseline tooling
in §10 have now been exercised for real, once, against the isolated
`vyoma_2_0_test_restore_check` database only — never against
`vyoma_2_0_test` or production:

- Fresh full TEST backup (18 collections, 158 documents) restored
  cleanly into `vyoma_2_0_test_restore_check` (158 restored, 0
  failures). Post-restore verification (full BSON-aware document/index/
  collection-options comparison, per §10 item 2's tooling) matched
  exactly. Evidence:
  `E:\vyoma-migration-backups\restore-check-drill-run-2026-12-02T05-03-48-633Z\`.
- **Distinction that matters**: this drill's pre/post "original TEST
  database unchanged" check was a **public-API-level** comparison
  (`dataIntegrityBaseline.mjs`) — zero blocking findings — which confirms
  the application-facing data `vyoma_2_0_test` serves was undisturbed. It
  is **not** the same guarantee as a full **DB-level** comparison
  (`dataIntegrityBaselineDbLevel.mjs`, which also covers collections with
  no public route at all, e.g. `users`, `formsubmissions`,
  `auditlogs`) — that deeper check has been exercised separately (§10
  item 2) but was not re-run as part of this specific drill. Do not
  conflate the two when reading evidence from this date.
- Independent encrypted USB copy completed: a 347.06 MB AES-256 +
  header-encrypted 7-Zip archive (`vyoma-migration-backups-encrypted-
  2026-12-02T05-20-55-200Z.7z.001` etc.), confirmed on a genuinely
  separate physical disk, integrity-tested before copy, SHA256-verified
  after copy. **Known, accepted residual risk**: 7-Zip's CLI has no
  working way to supply the archive password other than a literal `-p`
  command-line argument — this was briefly visible to anything inspecting
  the process list on the local machine during that one archive/test
  invocation (confirmed via direct testing of two alternatives, both of
  which failed — see `Backend/.migration-data/secureUsbArchiveCopy.ps1`'s
  own comments). The archive password itself was never printed to
  console output or written to any log file, and used once.
- **Historical unencrypted USB exposure**: before the encrypted-archive
  workflow existed, raw backup content was never copied to the USB —
  this was confirmed, not assumed, before the encrypted workflow was
  built. Nothing to remediate on that point.
- **Outstanding external-asset-preservation limitations** (unchanged from
  the prior asset-preservation work): the 2 newsletter "flipbook" viewer
  pages are preserved only as their shell HTML, not their full per-page
  images; the 2 Endorsal-hosted testimonial videos remain
  reference-mapped only (URL + ownership note), not downloaded, pending
  separate licensing confirmation.

## Status

This is primarily a planning document. A real restore **drill** (per §11
above) has now been executed, once, against the isolated
`vyoma_2_0_test_restore_check` database only. No rollback, restore, or
deployment has ever been executed against `vyoma_2_0_test`, any staging
environment, or production.
