#!/usr/bin/env bash
# Instant code rollback on the Lightsail host (ROLLBACK.md §3/§4): points
# ~/vyoma/current back at an earlier, already-built release and restarts the
# apps -- no rebuild. This does NOT roll back the database; see ROLLBACK.md §5
# before using it after a release that ran a data migration.
#
# Usage:
#   bash rollback.sh             -> switch to the release before the live one
#   bash rollback.sh --list      -> show the releases still on disk
#   bash rollback.sh <release>   -> switch to that release folder name
set -euo pipefail

VYOMA_HOME="${VYOMA_HOME:-$HOME/vyoma}"
RELEASES="$VYOMA_HOME/releases"
CURRENT="$VYOMA_HOME/current"
LOG_FILE="$VYOMA_HOME/deploys.log"
ECOSYSTEM_REL="deploy/lightsail/ecosystem.config.cjs"
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:4000}"
FRONTEND_URL="${FRONTEND_URL:-http://127.0.0.1:3000}"

die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

LIVE="$(readlink -f "$CURRENT" 2>/dev/null || true)"
# Newest first: release folder names start with a UTC timestamp.
mapfile -t ALL < <(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort -r)
[[ ${#ALL[@]} -gt 0 ]] || die "No releases found in $RELEASES."

if [[ "${1:-}" == "--list" ]]; then
  for dir in "${ALL[@]}"; do
    marker=" "; [[ "$dir" == "$LIVE" ]] && marker="*"
    printf '%s %s  (%s)\n' "$marker" "$(basename "$dir")" "$(cat "$dir/.release-sha" 2>/dev/null || echo '?')"
  done
  echo "* = live"
  exit 0
fi

if [[ -n "${1:-}" ]]; then
  TARGET="$RELEASES/$1"
  [[ -d "$TARGET" ]] || die "No such release: $1 (see --list)"
else
  TARGET=""
  for i in "${!ALL[@]}"; do
    if [[ "${ALL[$i]}" == "$LIVE" && $((i + 1)) -lt ${#ALL[@]} ]]; then TARGET="${ALL[$((i + 1))]}"; fi
  done
  [[ -n "$TARGET" ]] || die "No older release on disk to roll back to (see --list)."
fi
[[ "$TARGET" != "$LIVE" ]] || die "$(basename "$TARGET") is already live."
[[ -f "$TARGET/Frontend/.next/BUILD_ID" ]] || die "$(basename "$TARGET") has no finished frontend build -- cannot switch to it."

echo "Rolling back: $(basename "$LIVE") -> $(basename "$TARGET")"
ln -sfn "$TARGET" "$CURRENT.tmp" && mv -Tf "$CURRENT.tmp" "$CURRENT"
pm2 delete vyoma-backend vyoma-frontend >/dev/null 2>&1 || true
VYOMA_HOME="$VYOMA_HOME" pm2 start "$CURRENT/$ECOSYSTEM_REL" >/dev/null
pm2 save >/dev/null

ok=yes
for url in "$BACKEND_URL/api/v1/health" "$BACKEND_URL/api/v1/ready" "$FRONTEND_URL/"; do
  passed=no
  for _ in $(seq 1 45); do curl -fsS -o /dev/null --max-time 5 "$url" && { passed=yes; break; }; sleep 2; done
  echo "   $passed: $url"; [[ "$passed" == yes ]] || ok=no
done

printf '%s\tresult=rollback-%s\tsha=%s\tprevious=%s\trelease=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$([[ $ok == yes ]] && echo ok || echo UNHEALTHY)" "$(cat "$TARGET/.release-sha" 2>/dev/null || echo '?')" \
  "$(cat "$LIVE/.release-sha" 2>/dev/null || echo '?')" "$(basename "$TARGET")" >> "$LOG_FILE"

[[ "$ok" == yes ]] || die "Rolled back, but health checks failed -- check 'pm2 logs' (ROLLBACK.md §9)."
echo "Rollback complete. Database was not touched (ROLLBACK.md §5)."
