# Showwork Intelligence deployment and recovery

**Hold. These commands have not been executed on the VPS.** Use only after explicit approval, resolution of the release report blockers, a verified restore rehearsal, and confirmation that the serving host uses the repository's [systemd web layout](../../deploy/vps/showwork-web.service). A Netlify database configuration does not establish which host serves the web application. Do not run a second web deployment or scheduler on another host. No DNS change or publishing activation is required.

## Local release validation

Use a clean development checkout with Node 22, PostgreSQL 17 server tools, compatible pg_dump and pg_restore on PATH, and Chrome or Chromium. Keep production credentials out of the shell. The browser and in-memory SQL tools use a separate test lockfile. Set SHOWWORK_PG_BIN to the PostgreSQL 17 bin directory if it differs from the private development installation. Set INTELLIGENCE_TEST_CHROME for nonstandard paths.

```bash
set -euo pipefail
export DATABASE_URL=postgresql://localhost:1/disabled
export DIRECT_URL="$DATABASE_URL" PUBLISHING_DATABASE_URL="$DATABASE_URL"
npm ci --include=dev
npm ci --prefix tests/dependencies --ignore-scripts
node_modules/.bin/prisma generate
node_modules/.bin/prisma validate
node_modules/.bin/tsc --noEmit
npm run worker:native:package
npm test
npm run build
```

## 0. Read-only infrastructure verification

The two public hostnames resolve to the VPS. Both attempted SSH accounts rejected the available key. An operator with a provisioned key must run these checks. Replace the key path if necessary. Keep credentials, customer records and full logs private. Do not accept a changed host fingerprint without independent verification.

```bash
ssh -o StrictHostKeyChecking=yes -i ~/.ssh/showwork_vps showwork@162.35.116.148
sudo -i
hostname
uptime
df -h / /var/backups
free -h
systemctl --failed --no-pager
systemctl list-units --all 'showwork*' --no-pager
systemctl list-timers --all --no-pager
systemctl show showwork-web showwork-ai showwork-publishing showwork-reporting showwork-intelligence -p ActiveState -p SubState -p WorkingDirectory -p EnvironmentFiles -p NRestarts -p MemoryCurrent -p Result
journalctl -u showwork-web --since '24 hours ago' --grep='intelligence.refresh.failed' -q --no-pager | wc -l
find /var/backups/showwork -type f -name '*.dump' -printf '%TY-%Tm-%Td %s bytes\n'
awk -F= '/^[A-Za-z_][A-Za-z0-9_]*=/{print $1}' /etc/showwork/web.env | sort
sudo -u showwork git -C /home/showwork/web rev-parse HEAD
sudo -u showwork git -C /home/showwork/web status --short
```

Use the following command on the VPS to compare the live web service's database targets with the release report, without printing credentials. For a systemd deployment, confirm the actual running process, deployed configuration, staged configuration and the PostgreSQL service profile identify the same project. Check for alternate cron, PM2 and BullMQ owners before installing a timer.

```bash
PID=$(systemctl show showwork-web -p MainPID --value)
test "$PID" -gt 0
/usr/local/bin/node - "$PID" <<'NODE'
const fs=require('node:fs'),crypto=require('node:crypto')
for(const line of fs.readFileSync('/proc/'+process.argv[2]+'/environ','utf8').split('\0')){
 const i=line.indexOf('='),name=line.slice(0,i)
 if(!['DATABASE_URL','DIRECT_URL','PUBLISHING_DATABASE_URL'].includes(name))continue
 const value=line.slice(i+1)
 if(!URL.canParse(value))throw Error('Invalid database URL')
 const u=new URL(value)
 console.log(name,crypto.createHash('sha256').update([u.hostname,u.username,u.pathname].join('|')).digest('hex').slice(0,16))
}
NODE
```

If using Supabase CLI from an authenticated operator workstation, enter the project reference confirmed through the Supabase dashboard. Verify the retention window, restore rights, region, recovery point and restore isolation there as well. Inspect the database and deployment audit logs for 2026-12-16 12:50:43–12:50:48 UTC. Prisma history cannot identify the operator.

```bash
read -r -p "Confirmed Supabase project reference " PROJECT_REF
supabase backups list --project-ref "$PROJECT_REF"
vercel ls --environment production
netlify status
netlify sites:list
```

Stop if a target, ownership, backup, monitor or rollback dependency is unconfirmed. Never disable an existing service on the basis of DNS alone.

## 1. Manual preparation

Obtain the reviewed commit SHA including new files. Confirm the application owner, database project, production branch, Linux Node 22 binary, PostgreSQL 17 client, existing web service and scheduler ownership. Run in a root Bash session on that host. Keep secret values out of command history. Use the deployment secret store to stage a complete replacement web.env.next and leave web.env intact. The server and Next.js build need the existing application environment, including NEXT_PUBLIC_APP_URL, DATABASE_URL, DIRECT_URL, JWT_SECRET, ADMIN_EMAILS, CRON_SECRET and existing billing, storage, authentication and OAuth credentials. Preserve unrelated values.

- INTELLIGENCE_ACCESS is a JSON map from lowercase admin email to an array containing view and the necessary subset of operations, assistant, reports, export, approve, governance, surveys and settings. Policy operators also need governance and the specific policy capability described in section 6. Separate approval from export. Start with the designated verification admins only.
- INTELLIGENCE_TOTP_KEYS maps those emails to unique random 32-character Base32 secrets. Provision authenticators privately and confirm time synchronization. Do not put secrets in a public Next.js variable.
- INTELLIGENCE_EXPORT_KEY is 32 random bytes encoded as base64. Escrow it before use and retain prior keys for recovery. The worker and encrypted survey text depend on it.
- Keep INTELLIGENCE_COLLECTION_WORKER and PULSE_TRUST_PROXY false. Leave INTELLIGENCE_MERCHANT_KEYS and INTELLIGENCE_SOCIAL_PROVIDERS unset. Review the signing key and activation requirements in the [collection supplement](showwork-intelligence-live-collection.md).
- Start with INTELLIGENCE_APPROVED_SOURCES and INTELLIGENCE_COMMERCIAL_SURVEYS empty. Verify existing policies are off. Separate authorization and evidence are required for workflow, pulse and commercial sources. Commercial studies require individual approved survey IDs.
- Set INTELLIGENCE_AI_ENABLED=false until the provider and prompt handling are approved. For provider access set true, OPENAI_API_KEY, INTELLIGENCE_AI_MODEL, INTELLIGENCE_INPUT_USD_M and INTELLIGENCE_OUTPUT_USD_M using the approved model and actual per-million rates. The development test used OPENAI_CONTENT_MODEL explicitly. There is no automatic fallback to that model.
- Stage /etc/showwork/intelligence-curl.conf.next with two lines. Use the local loopback URL only if the web service binds there. Use the actual CRON_SECRET in the second line via secret management.

```text
url = "http://127.0.0.1:3000/api/cron/intelligence"
header = "Authorization: Bearer <injected CRON_SECRET>"
```

## 2. Preflight and isolated build

```bash
set -euo pipefail
umask 077
read -r -p "Approved full Git SHA " RELEASE
[[ "$RELEASE" =~ ^[0-9a-f]{40}$ ]]
WEB=/home/showwork/web
NEW=/home/showwork/web-$RELEASE
STATE=/var/backups/showwork/$RELEASE
test -d "$WEB/.git"
test ! -e "$NEW"
test ! -e "$STATE"
test ! -e "$WEB.previous-$RELEASE"
test ! -e "$WEB.failed-$RELEASE"
systemctl is-active showwork-web
systemctl list-timers --all | grep -i showwork || true
df -h /home/showwork /var/backups
free -h
timedatectl show -p NTPSynchronized
/usr/local/bin/node --version
pg_dump --version
install -d -m 0700 "$STATE"
cp -a /etc/showwork/web.env "$STATE/"
for f in /etc/showwork/intelligence-curl.conf /etc/systemd/system/showwork-intelligence.{service,timer}; do
  if test -f "$f"; then cp -a "$f" "$STATE/"; fi
done
systemctl is-enabled showwork-intelligence.timer >"$STATE/timer-state" || true
chown root:showwork /etc/showwork/{web.env,intelligence-curl.conf}.next
chmod 0640 /etc/showwork/{web.env,intelligence-curl.conf}.next
ORIGIN=$(sudo -u showwork git -C "$WEB" remote get-url origin)
sudo -u showwork git init "$NEW"
sudo -u showwork git -C "$NEW" remote add origin "$ORIGIN"
sudo -u showwork git -C "$NEW" fetch --no-tags --depth=1 origin "$RELEASE"
test "$(sudo -u showwork git -C "$NEW" rev-parse FETCH_HEAD)" = "$RELEASE"
files=$(sudo -u showwork git -C "$NEW" ls-tree -r --name-only FETCH_HEAD)
if grep -Ei '(^|/)backups/|[.](dump|backup|sql[.]gz)$' <<<"$files"; then exit 1; fi
sudo -u showwork git -C "$NEW" checkout --detach "$RELEASE"
test "$(git -c safe.directory="$NEW" -C "$NEW" rev-parse HEAD)" = "$RELEASE"
run_web() {
  systemd-run --quiet --wait --pipe --collect --uid=showwork --working-directory="$NEW" \
    -p EnvironmentFile=/etc/showwork/web.env.next "$@"
}
git -c safe.directory="$NEW" -C "$NEW" diff --exit-code HEAD --
run_web /usr/bin/env npm ci --include=dev
run_web "$NEW/node_modules/.bin/prisma" validate
run_web /usr/bin/env DATABASE_URL=postgresql://localhost:1/disabled DIRECT_URL=postgresql://localhost:1/disabled PUBLISHING_DATABASE_URL=postgresql://localhost:1/disabled npm run build
systemd-analyze verify "$NEW/deploy/vps/showwork-intelligence.service" "$NEW/deploy/vps/showwork-intelligence.timer"
```

Use a fresh directory and a remote origin that serves the approved commit by SHA. Stop if the shallow fetch fails. Build on an equivalent off-host runner if shared capacity is insufficient.

## 3. Backup and schema gate

Manually provision PostgreSQL service profiles showwork_prod and showwork_restore with verified TLS and protected password files. The restore target must be an empty disposable database in a separate project. Verify roles, extensions and recovery point with the database operator. Keep the backup on an encrypted volume. A provider snapshot with point-in-time recovery is also required.

```bash
PGSERVICE=showwork_prod pg_dump -Fc --no-owner --no-acl -n public -n intelligence -f "$STATE/release.dump"
pg_restore --list "$STATE/release.dump" >"$STATE/manifest"
sha256sum "$STATE/release.dump" >"$STATE/release.sha256"
# Requires separate authorization for an isolated encrypted recovery environment.
test "$(PGSERVICE=showwork_restore psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','intelligence')")" = 0
PGSERVICE=showwork_restore pg_restore --single-transaction --exit-on-error --no-owner --no-acl -d service=showwork_restore "$STATE/release.dump"
PGSERVICE=showwork_restore psql -X -v ON_ERROR_STOP=1 -c 'SELECT source,enabled FROM intelligence.policy'
PGSERVICE=showwork_prod psql -X -At -v ON_ERROR_STOP=1 -c 'SELECT migration_name,checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1' >"$STATE/applied"
(cd "$NEW" && for f in prisma/migrations/*/migration.sql; do printf '%s|%s\n' "$(basename "$(dirname "$f")")" "$(sha256sum "$f" | cut -d" " -f1)"; done) | LC_ALL=C sort >"$STATE/local"
LC_ALL=C sort -o "$STATE/applied" "$STATE/applied"
grep -vE '^(202612160003_reconcile_review_guard|202612160004_intelligence_source_gates|202612170001_live_research)\|' "$STATE/local" >"$STATE/expected-before"
test "$(wc -l <"$STATE/expected-before")" -eq 153
test "$(wc -l <"$STATE/local")" -eq 156
diff -u "$STATE/applied" "$STATE/expected-before"
test "$(PGSERVICE=showwork_prod psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL')" = 0
test "$(PGSERVICE=showwork_prod psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM intelligence.policy WHERE enabled')" = 0
```

**Stop on any difference.** This gate is specific to the checked 153-migration project. The first two Intelligence migrations are complete. The recovered October file matches production. Never replay it or alter the migration table. Review the restore with the data owner before proceeding. Confirm the production service profile matches the staged DIRECT_URL and DATABASE_URL. Freeze other migration runners and confirm the three pending migration files match the hashes in the decision report and [collection supplement](showwork-intelligence-live-collection.md).

**Only after explicit database approval**, run these commands in the same shell during the approved window. Prisma deploys every pending migration. Stop on failure, inspect the partial result and preserve all records.

```bash
run_web "$NEW/node_modules/.bin/prisma" migrate deploy
run_web "$NEW/node_modules/.bin/prisma" migrate status
PGSERVICE=showwork_prod psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT migration_name,checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1' | LC_ALL=C sort >"$STATE/after"
diff -u "$STATE/local" "$STATE/after"
test "$(PGSERVICE=showwork_prod psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM intelligence.policy WHERE NOT enabled')" = 5
PGSERVICE=showwork_prod psql -X -v ON_ERROR_STOP=1 -c "SELECT tgname,tgenabled FROM pg_trigger WHERE tgname LIKE 'calendar_post%review%'" -c "SELECT pg_get_functiondef('public.calendar_post_review_media_changed()'::regprocedure)"
```

Confirm all four review triggers are enabled and the media function contains both APPROVED_CONTENT_LOCKED and POST_ASSET_REASSIGNMENT_NOT_ALLOWED. Do not send a test write to production. The application rollback keeps both forward migrations in place.

## 4. Web cutover and scheduler

Use a maintenance window. Confirm no duplicate scheduler, complete any in-flight export, and keep the prior checkout. The standalone Intelligence worker is a timer calling the authenticated application endpoint. Do not enable a publishing worker or replace the existing AI worker for this release.

```bash
if systemctl is-active --quiet showwork-intelligence.timer; then systemctl stop showwork-intelligence.timer; fi
if systemctl is-active --quiet showwork-intelligence.service; then exit 1; fi
systemctl stop showwork-web
mv "$WEB" "$WEB.previous-$RELEASE"
mv "$NEW" "$WEB"
install -o root -g showwork -m 0640 /etc/showwork/web.env.next /etc/showwork/web.env
install -o root -g showwork -m 0640 /etc/showwork/intelligence-curl.conf.next /etc/showwork/intelligence-curl.conf
install -m 0644 "$WEB"/deploy/vps/showwork-intelligence.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start showwork-web
systemctl is-active showwork-web
curl --retry 8 --retry-connrefused -fsS -o /dev/null http://127.0.0.1:3000/login
for endpoint in admin/intelligence intelligence/business cron/intelligence; do
  test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:3000/api/$endpoint")" = 403
done
```

**Manual checkpoint.** The first scheduled run includes retention deletions. Confirm retention approval, current policies and backup before executing it. Confirm MFA, signed-in denial for unauthorized users, legacy workspace access, new trial without charging, reporting isolation, export approval, withdrawal and notification delivery with controlled accounts.

```bash
systemctl start showwork-intelligence.service
systemctl show showwork-intelligence.service -p Result -p ExecMainStatus
journalctl -u showwork-web --since '10 minutes ago' --grep='intelligence.refresh' --no-pager
systemctl enable --now showwork-intelligence.timer
systemctl list-timers --all showwork-intelligence.timer
PGSERVICE=showwork_prod psql -X -v ON_ERROR_STOP=1 -c 'SELECT kind,status,count(*) FROM intelligence.document GROUP BY 1,2' -c 'SELECT max(refreshed),count(*) FROM intelligence.fact'
```

After separate source approval, the worker backfills up to 500 eligible joins from 90 days per pass and refreshes the current and two prior Lagos months. Use one service start per reviewed batch. Check database CPU, latency, waits and error rates before repeating. No pre-enrollment activity may be imported. The timer runs hourly with jitter. Check two successive runs and alert on missing runs, failed exports, increasing queue age, expired data and application latency. A successful service exit alone does not prove an export was processed.

## 5. Rollback

Manually suspend source policies, revoke distribution access and preserve audit evidence. In the same shell, or restore RELEASE, WEB and STATE as above, run only after confirming the previous checkout exists and the new checkout is active.

```bash
set -euo pipefail
test -d "$WEB.previous-$RELEASE"
test ! -e "$WEB.failed-$RELEASE"
test "$(sudo -u showwork git -C "$WEB" rev-parse HEAD)" = "$RELEASE"
systemctl disable --now showwork-intelligence.timer
if systemctl is-active --quiet showwork-intelligence.service; then exit 1; fi
systemctl stop showwork-web
mv "$WEB" "$WEB.failed-$RELEASE"
mv "$WEB.previous-$RELEASE" "$WEB"
cp -a "$STATE/web.env" /etc/showwork/web.env
for f in /etc/showwork/intelligence-curl.conf /etc/systemd/system/showwork-intelligence.{service,timer}; do
  if test -f "$STATE/${f##*/}"; then cp -a "$STATE/${f##*/}" "$f"; elif test -f "$f"; then mv "$f" "$STATE/failed-${f##*/}"; fi
done
systemctl daemon-reload
systemctl start showwork-web
systemctl is-active showwork-web
curl --retry 8 --retry-connrefused -fsS -o /dev/null http://127.0.0.1:3000/login
if grep -qx enabled "$STATE/timer-state"; then systemctl enable --now showwork-intelligence.timer; fi
```

Keep the additive database schema. Arrange retention and deletion processing if the previous release has no compatible scheduler. Recheck login, queues, webhooks and public workspace access. Restore production data only under a separate incident authorization with reconciliation of withdrawals, deletions and external effects. The restore command above is for the disposable project only.


## 6. Source activation after separate approval

Leave all policies off during deployment. A governance admin must have an active admin account, MFA, `view`, `governance` and the specific permission below. Stage only the approved source names in the comma-separated `INTELLIGENCE_APPROVED_SOURCES` list through the service secret manager. Restart the web service in an approved window after changes. Enabling the environment list alone does not activate collection. Removing a name alone does not revoke an already enabled database policy.

| Source | Permission | Eligibility |
|---|---|---|
| workflow | policy.workflow | Verified businesses and opted-in activity from enrollment onward |
| pulse | policy.pulse | Published, in-window survey matching the eligible business and voluntary responses |
| commercial | policy.commercial | Approved survey IDs, export key, separate commercial consent, valid Pulse approval and independent export review |
| social | policy.social | Requires review of the [collection gates](showwork-intelligence-live-collection.md) |
| consumer | policy.consumer | Requires review of the [collection gates](showwork-intelligence-live-collection.md) |

Use Admin → Showwork Intelligence → Data Governance. Select the approved source, enter the approval reference and a future expiry, then select Enable. Verify the policy and its audit entry using the read-only command below. Workflow and Pulse operate without commercial permission. Commercial release has additional eligibility checks. Suspending a policy requires its own permission and governance. Select Suspend immediately if evidence is withdrawn. Verify the change before removing the source from the environment. Do not activate social or consumer collection by editing SQL.

```bash
PGSERVICE=showwork_prod psql -X -v ON_ERROR_STOP=1 -c 'SELECT source,enabled,expires FROM intelligence.policy ORDER BY source' -c "SELECT created,action FROM intelligence.audit WHERE action LIKE 'policy.%' OR action LIKE 'denied.%' ORDER BY id DESC LIMIT 20"
```
