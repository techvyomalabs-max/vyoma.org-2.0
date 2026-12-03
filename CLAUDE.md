# Vyoma.org 2.0 — repository-wide rules

This file is intentionally short. The authoritative, detailed rules live
in the two files below — read them before any database-targeting,
backup/restore, or rollback-related work, and do not duplicate their
content here.

- **`ROLLBACK.md`** (repo root) — the deployment rollback runbook,
  including §10 "Permanent data-preservation requirements": fresh-backup-
  before-restore, DB-level integrity baseline, restore-check preservation,
  independent backup copy, and the permanent read-only status of the
  original live WordPress site.
- **`Backend/STAGING.md`** — environment/credential safety, WordPress
  migration script safety, and its own "Permanent data-preservation and
  credential-handling rules" section: secure credential entry, exact
  database-target enforcement, evidence-directory conventions, and the
  independent backup-copy procedure.

## The rules that matter most, every time

- `https://vyoma.org` (the original live WordPress site) is permanently
  **read-only**. Nothing in this repository ever writes to it.
- Every real database credential is entered via `Read-Host -AsSecureString`
  (or equivalent), never typed in plaintext into a command, script
  argument, or committed file.
- Every database-targeting tool enforces the exact cluster host
  (`vyoma-test-cluster.ctnt2ww.mongodb.net`) and exact database name
  (`vyoma_2_0_test`) before connecting. `vyoma_migration_dryrun` is
  permanently protected and is never a valid target.
- Backup/baseline evidence lives under `E:\vyoma-migration-backups\` in a
  fresh, timestamped directory per run — never overwritten.
- Keep **Vyoma.org 2.0** and **DSG 2.0** completely separate. Nothing in
  this repository is shared with, or applied to, DSG 2.0.

See `Frontend/CLAUDE.md` (and `Frontend/AGENTS.md`) for Frontend-specific
conventions.

## No AI attribution in commits or pull requests

Never add a "Co-Authored-By: Claude ..." trailer to a commit message, and
never add a "Generated with Claude Code" (or similar) line to a pull
request description, in this repository. This is enforced at the
settings level via `.claude/settings.json`'s `attribution.commit` and
`attribution.pr` keys (both set to an empty string) — this CLAUDE.md note
exists only as a secondary, human-readable record of that decision, not
as the primary enforcement mechanism. Git author/committer identity is
never affected either way; this only concerns text appended to commit
messages and PR descriptions.
