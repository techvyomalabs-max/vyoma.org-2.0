#!/usr/bin/env bash
# Deploy one git commit of vyoma.org 2.0 to this Lightsail instance.
# See deploy/lightsail/README.md and ROLLBACK.md.
#
# Usage:
#   bash ~/vyoma/repo/deploy/lightsail/deploy.sh <git-ref>     e.g. origin/main, a SHA, a tag
#
# What it does, in order (the live site keeps serving until step 6):
#   1. ROLLBACK.md §1/§2 gate: asks for the database backup taken for this
#      release and whether it contains a data migration; refuses without a
#      backup reference.
#   2. Fetches and resolves <git-ref> to an exact commit SHA.
#   3. Extracts that commit into ~/vyoma/releases/<UTC-time>-<sha>/
#   4. Links ~/vyoma/shared/{backend,frontend}.env into the release.
#   5. npm ci (Backend + Frontend) and `next build` -- in the new folder only.
#   6. Points ~/vyoma/current at the new release and restarts both apps.
#   7. Health checks: backend /api/v1/health + /api/v1/ready, frontend /.
#      On failure it switches `current` back to the previous release
#      automatically and restarts it.
#   8. Appends a line to ~/vyoma/deploys.log and keeps the newest 3 releases.
#
# Non-interactive use: BACKUP_REF="..." MIGRATION=no bash deploy.sh <ref>
# BACKUP_REF=auto: this script takes the database backup itself, with
# Backend/scripts/backup/backupDatabase.mjs, right before switching the live
# release -- and refuses to switch if that backup fails. GitHub auto-deploys
# (ci-deploy.sh) always use this mode. Answering "auto" at the prompt works too.
set -euo pipefail

REF="${1:-}"
VYOMA_HOME="${VYOMA_HOME:-$HOME/vyoma}"
REPO="$VYOMA_HOME/repo"
RELEASES="$VYOMA_HOME/releases"
SHARED="$VYOMA_HOME/shared"
CURRENT="$VYOMA_HOME/current"
LOG_FILE="$VYOMA_HOME/deploys.log"
BACKUPS="$VYOMA_HOME/backups"
KEEP_BACKUPS="${KEEP_BACKUPS:-10}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
ECOSYSTEM_REL="deploy/lightsail/ecosystem.config.cjs"
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:4000}"
FRONTEND_URL="${FRONTEND_URL:-http://127.0.0.1:3000}"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ -n "$REF" ]] || die "Usage: bash deploy.sh <git-ref>   (e.g. origin/main)"
[[ -d "$REPO/.git" ]] || die "$REPO not found -- run setup-server.sh first."

# Never two deploys at once (manual + automatic, or two merges in a row).
# Taken before the script refresh below and kept across its re-exec (the
# open descriptor 9 and the marker variable are both inherited).
if [[ -z "${VYOMA_DEPLOY_LOCKED:-}" ]]; then
  exec 9>"$VYOMA_HOME/.deploy.lock"
  flock -n 9 || die "Another deploy is already running on this server -- try again when it finishes."
  export VYOMA_DEPLOY_LOCKED=1
fi

# --- 0. Use the latest deploy scripts ----------------------------------------
# ~/vyoma/repo is only ever fetched, so its files would otherwise stay at the
# version cloned on setup day. Move it to origin/main (it holds no local work)
# and re-run this script from there, once. The commit being DEPLOYED is still
# exactly <git-ref>; only the tooling comes from main.
if [[ -z "${VYOMA_DEPLOY_SCRIPTS_UPDATED:-}" ]]; then
  git -C "$REPO" fetch -q --prune --tags origin
  git -C "$REPO" checkout -q -f --detach origin/main
  VYOMA_DEPLOY_SCRIPTS_UPDATED=1 exec bash "$REPO/deploy/lightsail/deploy.sh" "$@"
fi

for f in backend.env frontend.env; do
  [[ -s "$SHARED/$f" ]] || die "$SHARED/$f is missing or empty -- fill it in first (README step 6)."
done
grep -Eq '^NODE_ENV=(staging|production)$' "$SHARED/backend.env" || \
  die "backend.env must set NODE_ENV=staging or NODE_ENV=production explicitly (Backend/STAGING.md)."
if grep -Eq '^ALLOW_LOCAL_DEV_DEFAULTS=.+' "$SHARED/backend.env"; then
  die "backend.env sets ALLOW_LOCAL_DEV_DEFAULTS -- that is local-development only and must be empty on a server."
fi

# --- 1. Backup / release gate (ROLLBACK.md §1, §2) -------------------------
log "Pre-deployment backup check (ROLLBACK.md §1)"
if [[ -z "${BACKUP_REF:-}" ]]; then
  echo "A fresh database backup must be taken immediately before deploying"
  echo "(Backend/scripts/backup/backupDatabase.mjs, per Backend/STAGING.md)."
  echo "Type its path/timestamp, or 'auto' to have this script take it on the server just before switching."
  read -r -p "Backup path / timestamp, or auto: " BACKUP_REF
fi
[[ -n "${BACKUP_REF// }" ]] || die "No backup reference given -- deployment refused (ROLLBACK.md §1)."
if [[ -z "${MIGRATION:-}" ]]; then
  read -r -p "Does this release include a data migration script? [y/N]: " MIGRATION
fi
case "${MIGRATION,,}" in y|yes) MIGRATION=yes ;; *) MIGRATION=no ;; esac
[[ "$MIGRATION" == no ]] || warn "Migration release: run the migration separately per Backend/STAGING.md; this script never runs migrations."

# --- 2. Resolve the commit -------------------------------------------------
log "Fetching $REF"
git -C "$REPO" fetch --prune --tags origin
SHA="$(git -C "$REPO" rev-parse --verify "${REF}^{commit}")" || die "Unknown git ref: $REF"
SHORT="${SHA:0:7}"
PREV_RELEASE=""
PREV_SHA="none"
if [[ -L "$CURRENT" ]]; then
  PREV_RELEASE="$(readlink -f "$CURRENT")"
  PREV_SHA="$(cat "$PREV_RELEASE/.release-sha" 2>/dev/null || echo unknown)"
fi
echo "Deploying $SHA  (currently live: $PREV_SHA)"
[[ "$SHA" != "$PREV_SHA" ]] || warn "This commit is already live -- rebuilding it anyway."

# --- 3./4. Extract release and link env files ------------------------------
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
NEW_RELEASE="$RELEASES/${STAMP}-${SHORT}"
log "Extracting into $NEW_RELEASE"
mkdir -p "$NEW_RELEASE"
git -C "$REPO" archive "$SHA" | tar -x -C "$NEW_RELEASE"
echo "$SHA" > "$NEW_RELEASE/.release-sha"
ln -sfn "$SHARED/backend.env" "$NEW_RELEASE/Backend/.env"
ln -sfn "$SHARED/frontend.env" "$NEW_RELEASE/Frontend/.env.production"

cleanup_failed_build() {
  warn "Deploy stopped before switching (build or backup failed) -- the live site was NOT changed. Removing $NEW_RELEASE"
  rm -rf "$NEW_RELEASE"
}
trap cleanup_failed_build ERR

# --- 5. Install and build (live site still on the old release) -------------
log "Backend: npm ci --omit=dev"
(cd "$NEW_RELEASE/Backend" && npm ci --omit=dev --no-audit --no-fund)
log "Frontend: npm ci"
(cd "$NEW_RELEASE/Frontend" && npm ci --no-audit --no-fund)
log "Frontend: next build"
(cd "$NEW_RELEASE/Frontend" && NODE_OPTIONS="--max-old-space-size=1536" npm run build)

# --- 5b. Automatic pre-switch database backup (BACKUP_REF=auto) --------------
# Taken as late as possible -- after the build, immediately before the live
# release changes -- with the repo's own backupDatabase.mjs (refuses the
# protected DB, only backs up the allow-listed database, verifies the dump,
# never prints the connection string). MONGODB_URI is read from backend.env
# into this one child process's environment only: never on a command line,
# never echoed. If the backup fails, the deploy stops and the live site is
# untouched (the ERR trap removes the half-built release).
if [[ "${BACKUP_REF,,}" == "auto" ]]; then
  log "Database backup before switching (ROLLBACK.md §1)"
  command -v mongodump >/dev/null || { echo "mongodump is not installed -- re-run setup-server.sh"; false; }
  mongo_uri="$(grep -m1 '^MONGODB_URI=' "$SHARED/backend.env" | cut -d= -f2- | sed -e 's/^["'"'"']//' -e 's/["'"'"']$//')"
  [[ -n "$mongo_uri" ]] || { echo "MONGODB_URI is not set in backend.env"; false; }
  mkdir -p "$BACKUPS"
  backup_out="$(cd "$NEW_RELEASE/Backend" && MONGODB_URI="$mongo_uri" node scripts/backup/backupDatabase.mjs --out-dir "$BACKUPS" --commit 2>&1)" || {
    printf '%s\n' "$backup_out" | tail -20
    echo "Database backup FAILED -- deployment stopped before switching; the live site is unchanged."
    false
  }
  unset mongo_uri
  printf '%s\n' "$backup_out" | grep -E '^\[done\]' || true
  BACKUP_REF="$(printf '%s\n' "$backup_out" | sed -n 's/^\[done\] Backup written to: //p' | tail -1)"
  [[ -n "$BACKUP_REF" ]] || { echo "Backup reported success but no backup path was found in its output."; false; }
  BACKUP_REF="auto:$BACKUP_REF"
fi
trap - ERR

# --- 6. Switch -------------------------------------------------------------
start_apps() {
  # delete + start (not reload) so PM2 re-reads ecosystem.config.cjs and picks
  # up the new release's real paths. A few seconds of downtime per deploy.
  # 9>&- : the PM2 daemon may be spawned here and lives on; it must not
  # inherit the deploy lock's file descriptor, or the lock would never free.
  pm2 delete vyoma-backend vyoma-frontend >/dev/null 2>&1 9>&- || true
  VYOMA_HOME="$VYOMA_HOME" pm2 start "$CURRENT/$ECOSYSTEM_REL" >/dev/null 9>&-
  pm2 save >/dev/null 9>&-
}

wait_for() { # url, label
  local url="$1" label="$2"
  for _ in $(seq 1 45); do
    if curl -fsS -o /dev/null --max-time 5 "$url"; then echo "   ok: $label"; return 0; fi
    sleep 2
  done
  echo "   FAILED: $label ($url)"; return 1
}

health_ok() {
  wait_for "$BACKEND_URL/api/v1/health" "backend liveness" &&
    wait_for "$BACKEND_URL/api/v1/ready" "backend readiness (database)" &&
    wait_for "$FRONTEND_URL/" "frontend home page"
}

log "Switching live release -> $(basename "$NEW_RELEASE")"
ln -sfn "$NEW_RELEASE" "$CURRENT.tmp" && mv -Tf "$CURRENT.tmp" "$CURRENT"
start_apps

# --- 7. Health checks, automatic rollback ----------------------------------
log "Health checks (ROLLBACK.md §7)"
if health_ok; then
  RESULT=success
else
  RESULT=failed
  pm2 logs --nostream --lines 40 vyoma-backend vyoma-frontend 9>&- || true
  if [[ -n "$PREV_RELEASE" && -d "$PREV_RELEASE" ]]; then
    warn "New release is unhealthy -- switching back to $(basename "$PREV_RELEASE")"
    ln -sfn "$PREV_RELEASE" "$CURRENT.tmp" && mv -Tf "$CURRENT.tmp" "$CURRENT"
    start_apps
    if health_ok; then RESULT=rolled-back; else RESULT=rolled-back-UNHEALTHY; fi
  fi
fi

# --- 8. Record and prune -----------------------------------------------------
printf '%s\tresult=%s\tsha=%s\tprevious=%s\tbackup=%s\tmigration=%s\trelease=%s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$RESULT" "$SHA" "$PREV_SHA" "$BACKUP_REF" "$MIGRATION" "$(basename "$NEW_RELEASE")" >> "$LOG_FILE"

LIVE="$(readlink -f "$CURRENT")"
# Release folder names start with a UTC timestamp, so name order = age order.
mapfile -t OLD < <(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +"$((KEEP_RELEASES + 1))")
for dir in "${OLD[@]}"; do
  [[ "$dir" == "$LIVE" || "$dir" == "$PREV_RELEASE" ]] && continue
  rm -rf "$dir"
done
# Automatic backups: keep the newest $KEEP_BACKUPS (names start with the
# database name and an ISO timestamp, so name order = age order).
if [[ -d "$BACKUPS" ]]; then
  mapfile -t OLD_BACKUPS < <(find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +"$((KEEP_BACKUPS + 1))")
  for dir in "${OLD_BACKUPS[@]}"; do rm -rf "$dir"; done
fi

case "$RESULT" in
  success)
    log "Deployed $SHA"
    echo "Previous release kept for instant rollback: bash $REPO/deploy/lightsail/rollback.sh"
    echo "Suggested tag (ROLLBACK.md §2): git tag deploy-$(date -u +%Y-%m-%d)-$SHORT $SHA && git push origin --tags"
    ;;
  rolled-back) die "Deploy of $SHA failed health checks; the previous release ($PREV_SHA) is live again." ;;
  *) die "Deploy of $SHA failed and the site is NOT healthy -- check 'pm2 logs' now (ROLLBACK.md §9)." ;;
esac
