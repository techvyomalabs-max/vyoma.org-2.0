#!/usr/bin/env bash
# The ONLY thing the GitHub Actions deploy key may run on this server.
#
# setup-deploy-key.sh installs that key in ~/.ssh/authorized_keys with
#   command="<this script>",no-pty,no-port-forwarding,...
# so sshd runs this script whatever the client asks for, and passes the
# requested command in $SSH_ORIGINAL_COMMAND. Accepted, exactly:
#   deploy <40-char commit SHA> <GitHub Actions run URL of this repository>
# Anything else is refused. A leaked deploy key can therefore only deploy a
# commit that exists in the repository -- never open a shell.
#
# Automatic deploys are allowed only to the STAGING server (backend.env
# NODE_ENV=staging), under the staging exception in ROLLBACK.md §1.
set -euo pipefail

VYOMA_HOME="${VYOMA_HOME:-$HOME/vyoma}"
REPO_RUN_URL_RE='^https://github\.com/techvyomalabs-max/vyoma\.org-2\.0/actions/runs/[0-9]+(/attempts/[0-9]+)?$'

die() { echo "ci-deploy: $*" >&2; exit 1; }

read -r action sha run_url extra <<<"${SSH_ORIGINAL_COMMAND:-}" || true
[[ "${action:-}" == "deploy" ]] || die "refused: only 'deploy <sha> <run-url>' is allowed for this key."
[[ "${sha:-}" =~ ^[0-9a-f]{40}$ ]] || die "refused: expected a full 40-character commit SHA."
[[ "${run_url:-}" =~ $REPO_RUN_URL_RE ]] || die "refused: expected this repository's GitHub Actions run URL."
[[ -z "${extra:-}" ]] || die "refused: unexpected extra arguments."

grep -Eq '^NODE_ENV=staging$' "$VYOMA_HOME/shared/backend.env" 2>/dev/null || \
  die "refused: automatic deploys are only allowed to the staging server (NODE_ENV=staging). Production deploys are manual, with a fresh backup (ROLLBACK.md §1)."

echo "ci-deploy: deploying $sha (requested by $run_url)"
BACKUP_REF="AUTO staging deploy -- no per-deploy backup (ROLLBACK.md §1 staging exception); run $run_url" \
MIGRATION=no \
  exec bash "$VYOMA_HOME/repo/deploy/lightsail/deploy.sh" "$sha"
