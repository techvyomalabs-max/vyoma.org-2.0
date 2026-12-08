#!/usr/bin/env bash
# One-time setup of a fresh AWS Lightsail Ubuntu 24.04 instance for
# vyoma.org 2.0 (frontend + backend). See deploy/lightsail/README.md.
#
# Usage (as the default `ubuntu` user, NOT root):
#   bash setup-server.sh <frontend-domain> <api-domain>
#   e.g. bash setup-server.sh new.vyoma.org api.new.vyoma.org
#
# Safe to re-run: every step checks whether it is already done.
# Installs: Node.js 22 (same major as CI), PM2, nginx, certbot, git,
#           MongoDB Database Tools (mongodump, for pre-deploy backups).
# Creates:  ~/vyoma/{repo,releases,shared} and the nginx site.
# Does NOT: request HTTPS certificates (needs DNS first -- see README),
#           write any secret, or deploy the app (deploy.sh does that).
set -euo pipefail

FRONTEND_DOMAIN="${1:-}"
API_DOMAIN="${2:-}"
REPO_URL="${REPO_URL:-https://github.com/techvyomalabs-max/vyoma.org-2.0.git}"
NODE_MAJOR=22
VYOMA_HOME="${VYOMA_HOME:-$HOME/vyoma}"
SWAP_SIZE_GB="${SWAP_SIZE_GB:-2}"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ -n "$FRONTEND_DOMAIN" && -n "$API_DOMAIN" ]] || die "Usage: bash setup-server.sh <frontend-domain> <api-domain>"
[[ "$FRONTEND_DOMAIN" =~ ^[a-z0-9.-]+$ && "$API_DOMAIN" =~ ^[a-z0-9.-]+$ ]] || die "Domains must be plain hostnames, e.g. new.vyoma.org"
[[ "$FRONTEND_DOMAIN" != "vyoma.org" && "$FRONTEND_DOMAIN" != "www.vyoma.org" ]] || \
  die "Refusing to configure vyoma.org/www.vyoma.org here: the live site is the WordPress site and moving it is a separate, approved cut-over step (README, 'Going live')."
[[ "$EUID" -ne 0 ]] || die "Run as the 'ubuntu' user (the script uses sudo where needed), not as root."

log "System packages"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl gnupg git nginx certbot python3-certbot-nginx build-essential

log "Node.js ${NODE_MAJOR}.x"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" != "$NODE_MAJOR" ]]; then
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | sudo gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" | sudo tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y nodejs
fi
node -v

log "MongoDB Database Tools (mongodump -- used by deploy.sh's automatic pre-deploy backup)"
if ! command -v mongodump >/dev/null; then
  if curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | sudo gpg --dearmor --yes -o /usr/share/keyrings/mongodb-server-8.0.gpg &&
     echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list >/dev/null &&
     sudo apt-get update -y && sudo apt-get install -y mongodb-database-tools; then
    :
  else
    printf '\033[1;33m%s\033[0m\n' "Could not install mongodb-database-tools automatically. Automatic deploys (which back up the database first) will refuse to run until 'mongodump' is installed -- see README, Troubleshooting."
  fi
fi
command -v mongodump >/dev/null && mongodump --version | head -1

log "PM2 (process manager, restarts the apps on crash and on reboot)"
command -v pm2 >/dev/null || sudo npm install -g pm2@latest
# Registers a systemd unit so `pm2 save`d apps come back after a reboot.
sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USER" --hp "$HOME" >/dev/null
pm2 install pm2-logrotate >/dev/null 2>&1 || true

log "Swap (${SWAP_SIZE_GB} GB) -- next build + both apps need more than 2 GB at peak"
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l "${SWAP_SIZE_GB}G" /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
swapon --show

log "Directories in $VYOMA_HOME"
mkdir -p "$VYOMA_HOME/releases" "$VYOMA_HOME/shared"
chmod 700 "$VYOMA_HOME/shared"

log "Repository clone (read-only use: deploy.sh only fetches and extracts commits)"
if [[ ! -d "$VYOMA_HOME/repo/.git" ]]; then
  git clone "$REPO_URL" "$VYOMA_HOME/repo"
else
  git -C "$VYOMA_HOME/repo" fetch --prune origin
fi

log "Environment files (secrets are filled in by hand -- see README step 6)"
if [[ ! -f "$VYOMA_HOME/shared/backend.env" ]]; then
  cp "$VYOMA_HOME/repo/Backend/.env.example" "$VYOMA_HOME/shared/backend.env"
  echo "   created shared/backend.env from Backend/.env.example -- EDIT IT before deploying"
fi
if [[ ! -f "$VYOMA_HOME/shared/frontend.env" ]]; then
  cp "$VYOMA_HOME/repo/deploy/lightsail/frontend.env.example" "$VYOMA_HOME/shared/frontend.env"
  echo "   created shared/frontend.env -- EDIT IT before deploying"
fi
chmod 600 "$VYOMA_HOME/shared/"*.env

log "nginx site for $FRONTEND_DOMAIN and $API_DOMAIN"
sed -e "s/__FRONTEND_DOMAIN__/${FRONTEND_DOMAIN}/g" -e "s/__API_DOMAIN__/${API_DOMAIN}/g" \
  "$VYOMA_HOME/repo/deploy/lightsail/nginx/vyoma.conf.template" | sudo tee /etc/nginx/sites-available/vyoma >/dev/null
sudo ln -sfn /etc/nginx/sites-available/vyoma /etc/nginx/sites-enabled/vyoma
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx

log "Done."
cat <<EOF

Next steps (README):
  6. Edit $VYOMA_HOME/shared/backend.env and $VYOMA_HOME/shared/frontend.env
  7. Point DNS:  $FRONTEND_DOMAIN and $API_DOMAIN  ->  this instance's static IP
  8. HTTPS:      sudo certbot --nginx -d $FRONTEND_DOMAIN -d $API_DOMAIN
  9. Deploy:     bash $VYOMA_HOME/repo/deploy/lightsail/deploy.sh origin/main
EOF
