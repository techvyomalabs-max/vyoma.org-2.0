#!/usr/bin/env bash
# Creates the SSH key GitHub Actions uses to deploy to this server
# (deploy/lightsail/README.md, "Automatic deploys"). Run once, as `ubuntu`.
#
# Same idea as DSG's "github_deploy" key, but locked down: in
# authorized_keys the key is bound to ci-deploy.sh, so it can only deploy a
# commit -- no shell, no port forwarding. The private key is printed once for
# you to paste into the GitHub secret LIGHTSAIL_SSH_KEY, then deleted from the
# server (the server only needs the public half).
set -euo pipefail

VYOMA_HOME="${VYOMA_HOME:-$HOME/vyoma}"
KEY="$HOME/.ssh/github_deploy_vyoma"
FORCED="$VYOMA_HOME/repo/deploy/lightsail/ci-deploy.sh"
AUTH="$HOME/.ssh/authorized_keys"

die() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ "$EUID" -ne 0 ]] || die "Run as the 'ubuntu' user, not root."
[[ -x "$FORCED" ]] || die "$FORCED not found -- run setup-server.sh first."
if grep -q 'github-actions-vyoma-deploy' "$AUTH" 2>/dev/null; then
  die "A vyoma deploy key is already installed. To replace it, delete its line (comment 'github-actions-vyoma-deploy') from $AUTH and run this again."
fi

mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
rm -f "$KEY" "$KEY.pub"
ssh-keygen -q -t ed25519 -N '' -C 'github-actions-vyoma-deploy' -f "$KEY"

printf 'command="%s",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-user-rc %s\n' \
  "$FORCED" "$(cat "$KEY.pub")" >> "$AUTH"
chmod 600 "$AUTH"

echo
echo "=== Add these as GitHub repository secrets (Settings -> Secrets and variables -> Actions) ==="
echo
echo "LIGHTSAIL_IP     = this server's static IP"
echo "LIGHTSAIL_USER   = $USER"
echo "LIGHTSAIL_SSH_KEY = everything between the lines below, including the BEGIN/END lines:"
echo "-----------------------------------------------------------------------------------"
cat "$KEY"
echo "-----------------------------------------------------------------------------------"
echo
echo "Optional, recommended -- LIGHTSAIL_HOST_FINGERPRINT (lets GitHub verify it is really this server):"
# appleboy/ssh-action is written in Go, whose SSH client prefers the server's
# ECDSA host key over ED25519 -- so the fingerprint GitHub checks is the ECDSA
# one (an ED25519 fingerprint here fails with "host key fingerprint mismatch").
if [[ -f /etc/ssh/ssh_host_ecdsa_key.pub ]]; then
  ssh-keygen -lf /etc/ssh/ssh_host_ecdsa_key.pub -E sha256 | awk '{print "  " $2}'
else
  ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub -E sha256 | awk '{print "  " $2}'
fi
echo

shred -u "$KEY" 2>/dev/null || rm -f "$KEY"
echo "The private key has now been deleted from this server. If you lose it before saving it in"
echo "GitHub, remove the 'github-actions-vyoma-deploy' line from $AUTH and run this script again."
