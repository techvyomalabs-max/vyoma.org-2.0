# Hosting vyoma.org 2.0 on AWS Lightsail

One Lightsail instance runs both apps, behind nginx with HTTPS. MongoDB stays
on Atlas and media stays on S3 — nothing on the instance's disk needs backing
up except the env files.

```
Visitor ──HTTPS──> nginx (80/443)
                    ├─ new.vyoma.org      ──> Next.js  (PM2 "vyoma-frontend", 127.0.0.1:3000)
                    └─ api.new.vyoma.org  ──> Express  (PM2 "vyoma-backend",  :4000)
                                                 ├─> MongoDB Atlas
                                                 └─> S3 (media), Gmail/SMTP, Razorpay, WhatsApp
```

This is the **production** server. It is first verified on test subdomains
(`new.vyoma.org` / `api.new.vyoma.org`); pointing `vyoma.org` itself at it is
a separate, approved step — see [Going live on vyoma.org](#going-live-on-vyomaorg-later).
The live WordPress site is never touched by anything here (repo `CLAUDE.md`).

Files in this folder:

| File | Purpose |
|---|---|
| `setup-server.sh` | One-time server setup: Node 22, PM2, nginx, certbot, swap, folders, nginx site |
| `deploy.sh` | Deploy a commit: backup gate → build in a new folder → switch → health checks → auto-rollback |
| `rollback.sh` | Instant switch back to an earlier, already-built release |
| `setup-deploy-key.sh` | Creates the GitHub Actions deploy key, locked to `ci-deploy.sh` |
| `ci-deploy.sh` | The only command that key may run: deploy one commit, with an automatic backup first |
| `../../.github/workflows/deploy-lightsail.yml` | Auto-deploy after CI passes on `main` (same flow as DSG) |
| `ecosystem.config.cjs` | PM2 definitions for both apps |
| `nginx/vyoma.conf.template` | nginx site (two server blocks) |
| `frontend.env.example` | Frontend env template |

---

## 1. Create the instance

Lightsail console → **Create instance**

- **Region:** Mumbai (`ap-south-1`) — closest to most visitors and to Atlas if your cluster is in Mumbai.
- **Platform / blueprint:** Linux/Unix → **OS Only → Ubuntu 24.04 LTS**.
- **Plan:** at least **2 GB RAM / 2 vCPU** (dual-stack). Choose **4 GB** if admins
  use photo background removal often — it is the most memory-hungry feature.
- **Name:** `vyoma-org-production`. Keep it separate from any other instance in the account.

## 2. Static IP

Networking → **Create static IP** → attach it to `vyoma-org-production`.
Note the IP — DNS and MongoDB Atlas both need it.

## 3. Firewall

Instance → Networking → IPv4 (and IPv6) firewall — keep only:

| Application | Port | Note |
|---|---|---|
| SSH | 22 | Leave open to all if you use automatic deploys (step 11); otherwise restrict to your office IP |
| HTTP | 80 | Needed for certbot and the redirect to HTTPS |
| HTTPS | 443 | |

Do **not** open 3000 or 4000; the apps are reached only through nginx.

## 4. MongoDB Atlas access

Atlas → Network Access → **Add IP Address** → the static IP with `/32`,
comment `vyoma-org lightsail`.

## 5. Run the setup script

Connect (Lightsail's browser SSH, or `ssh -i <key>.pem ubuntu@<static-ip>`), then:

```bash
curl -fsSL https://raw.githubusercontent.com/techvyomalabs-max/vyoma.org-2.0/main/deploy/lightsail/setup-server.sh -o setup-server.sh
bash setup-server.sh new.vyoma.org api.new.vyoma.org
```

It is safe to run again. It refuses `vyoma.org` / `www.vyoma.org` on purpose.

## 6. Fill in the environment files

Secrets are typed **on the server only** — never into chat, a commit, or a
command line (repo `CLAUDE.md` / `Backend/STAGING.md`).

```bash
nano ~/vyoma/shared/backend.env
nano ~/vyoma/shared/frontend.env
```

The easiest start is to copy each value from Render's Environment tab, then set
these host-specific ones:

**`backend.env`**

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (`staging` only for a separate test server; deploy.sh refuses anything else) |
| `ALLOW_LOCAL_DEV_DEFAULTS` | *(empty)* |
| `PORT` | `4000` |
| `TRUST_PROXY` | `1` (one nginx hop — rate limits and audit logs need the real visitor IP) |
| `CORS_ORIGIN` | `https://new.vyoma.org` |
| `FRONTEND_PUBLIC_URL` | `https://new.vyoma.org` |
| `MONGODB_URI` | Atlas connection string **including the database name** |
| `PREVIEW_SECRET` | same value as `DRAFT_MODE_SECRET` below |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | long random strings (`openssl rand -hex 48`) |
| `AWS_*`, `MAIL_PROVIDER` / `GMAIL_OAUTH_*` or `SMTP_*`, `RAZORPAY_*`, `WHATSAPP_*`, `ORG_*` | as on Render |

**`frontend.env`**

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `https://api.new.vyoma.org/api/v1` (must end in `/api/v1`) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | same as `RAZORPAY_KEY_ID`, or empty to keep the on-site donate form off |
| `DRAFT_MODE_SECRET` | same as `PREVIEW_SECRET` |

Both files stay `chmod 600`. `setup-server.sh` already set that.

## 7. DNS

Wherever `vyoma.org`'s DNS is managed, add two **A** records pointing at the
static IP (and AAAA if you use IPv6):

| Name | Type | Value |
|---|---|---|
| `new` | A | `<static-ip>` |
| `api.new` | A | `<static-ip>` |

This adds new names only; the existing `vyoma.org` / `www` records (WordPress)
are not changed. Check with `nslookup new.vyoma.org`.

## 8. HTTPS

Once both names resolve to the static IP:

```bash
sudo certbot --nginx -d new.vyoma.org -d api.new.vyoma.org --redirect
sudo certbot renew --dry-run      # renewal is automatic; this just proves it works
```

## 9. Back up the database, then deploy

`ROLLBACK.md` §1 requires a fresh backup immediately before every deploy.
Take it from your Windows machine with `Backend/scripts/backup/backupDatabase.mjs`
exactly as `Backend/STAGING.md` describes (secure credential entry, fresh
timestamped folder under `E:\vyoma-migration-backups\`). Then on the server:

```bash
bash ~/vyoma/repo/deploy/lightsail/deploy.sh origin/main
```

It asks for that backup's path/timestamp and whether the release has a data
migration, then builds the new release **in its own folder while the current
one keeps serving**, switches over, and checks:

- `http://127.0.0.1:4000/api/v1/health` (backend up)
- `http://127.0.0.1:4000/api/v1/ready` (backend + database)
- `http://127.0.0.1:3000/` (frontend renders)

If any check fails it switches back to the previous release by itself. Every
run is recorded in `~/vyoma/deploys.log` (time, result, SHA, previous SHA,
backup reference). The first `next build` takes a few minutes.

## 10. Verify

- https://api.new.vyoma.org/api/v1/health and `/api/v1/ready` → `{"success":true,...}`
- https://new.vyoma.org — home, about, blog, donate, privacy, terms (desktop + mobile)
- `/admin` login, edit + publish a page, upload an image (goes to S3)
- Submit the contact form and check the notification email arrives
- `pm2 status` → both apps `online`; `pm2 logs --lines 50` → no errors
- Reboot test: `sudo reboot`, wait a minute, the site comes back by itself

When this host replaces Render for real, update the Razorpay webhook URL to
`https://api.new.vyoma.org/api/v1/webhooks/razorpay`.

---

## 11. Automatic deploys on merge to main (GitHub Actions)

Same flow as DSG: merge to `main` → GitHub runs **CI** (backend tests,
frontend tests, production build) → only if CI passes, the
**Deploy to Lightsail** workflow connects over SSH and runs `deploy.sh` for
that exact commit. On the server, `deploy.sh` builds the release, then
**backs up the database** (`backupDatabase.mjs`, into `~/vyoma/backups/`),
and only if that backup succeeds switches the live site — with the same health
checks and automatic rollback. Do this after step 10 works by hand.

**a. Create the deploy key on the server**

```bash
bash ~/vyoma/repo/deploy/lightsail/setup-deploy-key.sh
```

It prints the private key once and then deletes it from the server. In
`~/.ssh/authorized_keys` the key is bound to `ci-deploy.sh`, so it can only
deploy a commit — no shell. Use a separate key from DSG's.

**b. Add the GitHub secrets**

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `LIGHTSAIL_IP` | the static IP |
| `LIGHTSAIL_USER` | `ubuntu` |
| `LIGHTSAIL_SSH_KEY` | the private key printed in (a), including the `BEGIN`/`END` lines |
| `LIGHTSAIL_HOST_FINGERPRINT` | optional: the `SHA256:…` line printed in (a) — the server's **ECDSA** host key, which is the one GitHub's SSH client checks |

**c. Check it**

Merge anything to `main` (or re-run the latest CI run on `main`). In
**Actions** you'll see *CI* finish, then *Deploy to Lightsail* start. Its log
shows the full `deploy.sh` output, including the backup. On the server,
`tail -1 ~/vyoma/deploys.log` shows the run with `backup=auto:/home/ubuntu/vyoma/backups/...`.

Notes:

- Every automatic deploy takes a fresh database backup first (`ROLLBACK.md` §1,
  "Automatic deploys"). Those backups stay on the server (newest 10 kept):
  copy one off the server regularly, and keep Lightsail snapshots on.
- Deploys never run **data migrations**: run them manually per
  `Backend/STAGING.md`, and consider pausing the workflow until then.
- Manual deploys can use the same automatic backup: answer `auto` at the
  backup prompt (or `BACKUP_REF=auto bash deploy.sh origin/main`).
- SSH can't be limited to your office IP while auto-deploy is on (GitHub's
  runners have no fixed IP); the locked-down key is what protects the server.
- To pause auto-deploys: Actions → *Deploy to Lightsail* →
  **⋯ → Disable workflow**.

---

## 12. Staging server (staging.vyoma.org)

A **separate** Lightsail instance that runs the `Staging` branch, so changes
can be checked on a real server before they reach `main`. It uses the same
scripts as production; nothing is shared with the production instance.

Flow: merge to `Staging` → **CI** → only if CI passes, **Deploy Staging to
Lightsail** (`.github/workflows/deploy-lightsail-staging.yml`) runs
`deploy.sh` on the staging server for that exact commit.

1. **Instance:** steps 1–3 above, with **Name** `vyoma-org-staging`, plan
   **2 GB**, its own **static IP** (`vyoma-org-staging-ip`).
2. **Atlas:** step 4 with the staging static IP, comment `vyoma-org lightsail staging`.
3. **Setup:** step 5 with the staging domains:
   ```bash
   bash setup-server.sh staging.vyoma.org api.staging.vyoma.org
   ```
4. **Environment files:** step 6, copying values from production, except:

   | File | Variable | Staging value |
   |---|---|---|
   | backend.env | `NODE_ENV` | `staging` |
   | backend.env | `CORS_ORIGIN`, `FRONTEND_PUBLIC_URL` | `https://staging.vyoma.org` |
   | backend.env | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | **new** random values (`openssl rand -hex 48`), never production's |
   | frontend.env | `NEXT_PUBLIC_API_BASE_URL` | `https://api.staging.vyoma.org/api/v1` |

   While production and staging share one database (`vyoma_2_0_test`),
   anything changed in the staging admin **also changes the production
   site**, and staging must use the same S3 bucket/CloudFront settings, or
   images would be missing on one side.
5. **DNS** (step 7): `staging.vyoma.org` and `api.staging.vyoma.org` → the
   **staging** static IP. Leave every other `vyoma.org` record alone.
6. **HTTPS** (step 8):
   ```bash
   sudo certbot --nginx -d staging.vyoma.org -d api.staging.vyoma.org --redirect
   ```
7. **First deploy** by hand (step 9):
   ```bash
   BACKUP_REF=auto MIGRATION=no bash ~/vyoma/repo/deploy/lightsail/deploy.sh origin/Staging
   ```
8. **Automatic deploys:** on the **staging** server run
   `bash ~/vyoma/repo/deploy/lightsail/setup-deploy-key.sh` (a new key, never
   production's), then add these GitHub secrets — note the `STAGING` names:

   | Secret | Value |
   |---|---|
   | `LIGHTSAIL_STAGING_IP` | the staging static IP |
   | `LIGHTSAIL_STAGING_USER` | `ubuntu` |
   | `LIGHTSAIL_STAGING_SSH_KEY` | the private key the script printed (the script labels it `LIGHTSAIL_SSH_KEY`; save it under the `STAGING` name instead) |
   | `LIGHTSAIL_STAGING_HOST_FINGERPRINT` | optional: the `SHA256:…` line it printed |

   Check: merge anything to `Staging` → Actions shows *CI*, then
   *Deploy Staging to Lightsail*.

To pause only staging deploys: Actions → *Deploy Staging to Lightsail* →
**⋯ → Disable workflow**.

---

## Day-to-day

| Task | Command |
|---|---|
| Deploy latest `main` | automatic after each merge (step 11), or by hand: `bash ~/vyoma/repo/deploy/lightsail/deploy.sh origin/main` |
| Deploy a specific commit/tag | `bash ~/vyoma/repo/deploy/lightsail/deploy.sh <sha-or-tag>` |
| Roll back to the previous release | `bash ~/vyoma/repo/deploy/lightsail/rollback.sh` |
| See releases on disk | `bash ~/vyoma/repo/deploy/lightsail/rollback.sh --list` |
| Status / logs | `pm2 status` · `pm2 logs vyoma-backend` · `pm2 logs vyoma-frontend` |
| Changed `backend.env` | `pm2 restart vyoma-backend` |
| Changed `frontend.env` | run `deploy.sh` again — `NEXT_PUBLIC_*` values are baked in at build time |
| Deploy history | `cat ~/vyoma/deploys.log` (automatic runs also in GitHub → Actions) |

The newest 3 releases are kept, so a rollback is instant (no rebuild).
Rollback restores **code only** — after a release that ran a data migration,
follow `ROLLBACK.md` §5 for the database.

Turn on **automatic snapshots** for the instance (Lightsail → Snapshots) as a
safety net for the server itself; the data lives in Atlas/S3 and has its own
backups.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| deploy.sh fails at `npm ci` with an onnxruntime 404 | `Backend/.npmrc` missing from the commit being deployed |
| `next build` killed / "JavaScript heap out of memory" | Too little RAM — check `swapon --show`, or move to the 4 GB plan |
| `/ready` fails, `/health` OK | Atlas Network Access doesn't include the static IP, or `MONGODB_URI` is wrong |
| Backend exits at boot with a NODE_ENV / JWT / FRONTEND_PUBLIC_URL error | Fix `backend.env` (those checks are deliberate — `Backend/STAGING.md`) |
| Site shows "This page couldn't load" | `NEXT_PUBLIC_API_BASE_URL` missing `/api/v1`, or CORS_ORIGIN doesn't match the frontend URL — fix and redeploy |
| 502 Bad Gateway | An app is down: `pm2 status`, `pm2 logs` |
| 413 on upload | Images over 15 MB, or PDF/MP3 over 40 MB (backend limit); anything over 45 MB is refused by nginx (`client_max_body_size` in the nginx site) |
| Deploy workflow: "Deploy skipped" notice | `LIGHTSAIL_IP` / `LIGHTSAIL_SSH_KEY` secrets not added yet |
| Deploy workflow: `ssh: handshake failed` / `unable to authenticate` | Wrong `LIGHTSAIL_SSH_KEY` (must include BEGIN/END lines) or `LIGHTSAIL_USER`; or `host key fingerprint mismatch`: set `LIGHTSAIL_HOST_FINGERPRINT` to the ECDSA one (`ssh-keygen -lf /etc/ssh/ssh_host_ecdsa_key.pub -E sha256`) |
| Deploy workflow: `ci-deploy: refused ...` | `backend.env` doesn't set `NODE_ENV=staging` or `production`, or the request wasn't a plain deploy |
| "Database backup FAILED -- deployment stopped" | Live site unchanged. Check `MONGODB_URI` in `backend.env`, Atlas Network Access, and disk space (`df -h`); `mongodump --version` must work |
| "mongodump is not installed" | Re-run `setup-server.sh`, or install the `mongodb-database-tools` package manually |
| Backup refused: database not allow-listed | `backupDatabase.mjs` only backs up the database named in `protectedDbGuard.mjs` (`vyoma_2_0_test`); update that file in a reviewed PR if production moves to another database name |
| "Another deploy is already running" | A deploy is in progress (lock in `~/vyoma/.deploy.lock`); wait for it |

---

## Going live on vyoma.org (later)

Not part of this setup. Needs approval, and these must be done first:

1. **Legacy URL redirects.** Old WordPress links (e.g. `/team/`) are only
   redirected by the backend's `redirectMiddleware` and by the CloudFront
   function prepared in `infra/cloudfront/` for the earlier static-hosting
   plan. On this host those URLs reach Next.js and would 404, so a redirect
   step on the frontend domain (for example an nginx map generated from
   `infra/cloudfront/redirect-map.generated.json`) is needed before cut-over.
2. Re-run `setup-server.sh`-style nginx config for `vyoma.org` + `www.vyoma.org`
   (the script deliberately refuses these today), update `CORS_ORIGIN`,
   `FRONTEND_PUBLIC_URL`, `NEXT_PUBLIC_API_BASE_URL`, then redeploy.
3. Lower the DNS TTL a day ahead, then change the `vyoma.org` / `www` records.
   This only changes where the name points; the WordPress server itself stays
   untouched and read-only, so pointing DNS back is the rollback.
4. Razorpay: if the on-site donate form is used, register `vyoma.org` as an
   additional website on the Razorpay account.
