# WhatsApp Coexistence production rollout

Run these commands only after approving the release and signing in to the production VPS. The website service in this repository is `showwork-web`, with its environment in `/etc/showwork/web.env`. Confirm the active unit and paths first.

## 1. Inspect the VPS and stage the reviewed release

```bash
sudo systemctl show showwork-web -p ActiveState -p MainPID -p WorkingDirectory -p EnvironmentFiles
sudo nginx -T 2>&1 | awk '/^# configuration file /{f=$0} /server_name.*useshowwork\.com|listen.*443|client_max_body_size/{print f; print}'
command -v node psql pg_dump pg_restore
```

Stage the exact reviewed commit in a separate release directory. Run `npm ci` and the normal production build there with the existing build environment and the correct public settings. Keep the currently running release available. Confirm the service will start Next.js directly or use the new safe `npm start`. Older releases may still have the destructive `prestart` hook.

## 2. Add the validated signup configuration and the existing production key

Run this block once. Paste the same key saved for Production in Vercel at the hidden prompt. Do not generate another key. The command preserves the file owner, permissions, and other settings. It refuses to replace a different existing encryption key. The running service reads the new settings when the approved release starts.

```bash
sudo python3 - <<'PY'
import getpass
import os
import pathlib
import re
import stat
import tempfile

path = pathlib.Path("/etc/showwork/web.env").resolve(strict=True)
info = path.stat()
if stat.S_IMODE(info.st_mode) & 0o007:
    raise SystemExit("The service env file is accessible to other users. Review permissions first.")
text = path.read_text()
key = getpass.getpass("Paste the existing production WhatsApp encryption key: ")
if not re.fullmatch(r"[0-9a-fA-F]{64}", key):
    raise SystemExit("Expected a 64-character hexadecimal key.")
pattern = r"(?m)^\s*WHATSAPP_TOKEN_ENCRYPTION_KEY\s*=\s*([^\r\n]*)"
for saved in re.findall(pattern, text):
    if saved.strip().strip('"\'').lower() != key.lower():
        raise SystemExit("A different key is already configured. Stop and reconcile the keys.")
updates = {
    "WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID": "1806703427075642",
    "WHATSAPP_TOKEN_ENCRYPTION_KEY": key,
}
lines = [line for line in text.splitlines() if not any(
    re.match(r"^\s*" + re.escape(name) + r"\s*=", line) for name in updates)]
lines.extend(f"{name}={value}" for name, value in updates.items())
fd, temporary = tempfile.mkstemp(prefix=".web.env.", dir=path.parent)
try:
    os.fchown(fd, info.st_uid, info.st_gid)
    os.fchmod(fd, stat.S_IMODE(info.st_mode))
    with os.fdopen(fd, "w") as output:
        output.write("\n".join(lines) + "\n")
        output.flush()
        os.fsync(output.fileno())
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
print("WhatsApp settings saved. The running service has not been restarted.")
PY
```

Verify the file through the same systemd environment parser used by the web service. This one-shot command prints names and checks, never values. It does not start Showwork.

```bash
sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env /usr/bin/python3 -c '
import os,re,sys
required="WHATSAPP_APP_ID WHATSAPP_APP_SECRET WHATSAPP_WEBHOOK_VERIFY_TOKEN WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID WHATSAPP_TOKEN_ENCRYPTION_KEY CRON_SECRET DATABASE_URL DIRECT_URL NEXT_PUBLIC_APP_URL FACEBOOK_APP_ID FACEBOOK_APP_SECRET ADMIN_EMAILS".split()
missing=[key for key in required if not os.environ.get(key)]
for key in required: print(key, "present" if key not in missing else "MISSING")
valid=bool(re.fullmatch(r"[0-9a-fA-F]{64}",os.environ.get("WHATSAPP_TOKEN_ENCRYPTION_KEY","")))
match=os.environ.get("WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID")=="1806703427075642"
print("Encryption key format valid:", valid)
print("Signup configuration matches:", match)
sys.exit(bool(missing) or not valid or not match)
'
```

The scheduler needs the matching `CRON_SECRET`. It only needs the WhatsApp key if it directly executes code that decrypts a WhatsApp credential. A scheduler making an HTTP request to the app does not need the key.

## 3. Confirm the database the running web service uses

Compare three fingerprints before migrating: the live service's `DATABASE_URL`, its `DIRECT_URL`, and the staged service environment's `DIRECT_URL`. Compare the result with the independently verified production migration connection. The fingerprint is calculated from applied Prisma migration IDs and checksums. It identifies a shared migration history, so also confirm the Supabase project reference with the DBA if a cloned database could contain the same history.

```bash
sudo python3 - <<'PY'
import os, pathlib, subprocess, urllib.parse
pid = subprocess.check_output(["systemctl", "show", "-p", "MainPID", "--value", "showwork-web"], text=True).strip()
live = dict(entry.split(b"=", 1) for entry in pathlib.Path(f"/proc/{pid}/environ").read_bytes().split(b"\0") if b"=" in entry)
sql = """SELECT current_database(), md5(string_agg(id || ':' || checksum, ',' ORDER BY id))
FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;"""
outputs = []
for name in ("DATABASE_URL", "DIRECT_URL"):
    url = urllib.parse.urlsplit(live[name.encode()].decode())
    env = {**os.environ, "PGHOST": url.hostname, "PGPORT": str(url.port or 5432),
           "PGUSER": urllib.parse.unquote(url.username), "PGPASSWORD": urllib.parse.unquote(url.password),
           "PGDATABASE": urllib.parse.unquote(url.path[1:]),
           "PGSSLMODE": urllib.parse.parse_qs(url.query).get("sslmode", ["require"])[0],
           "PGOPTIONS": "-c default_transaction_read_only=on -c statement_timeout=15000", "PGCONNECT_TIMEOUT": "8"}
    value = subprocess.check_output(["psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql], env=env, text=True).strip()
    print(name, url.hostname, value)
    outputs.append(value)
if outputs[0] != outputs[1]:
    raise SystemExit("Runtime and migration histories differ. Stop.")
PY
```

Check the staged environment's direct connection without printing the URL. The SQL below reads only migration history.

```bash
sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env /usr/bin/python3 -c '
import os,subprocess,urllib.parse
u=urllib.parse.urlsplit(os.environ["DIRECT_URL"])
e={**os.environ,"PGHOST":u.hostname,"PGPORT":str(u.port or 5432),"PGUSER":urllib.parse.unquote(u.username),
   "PGPASSWORD":urllib.parse.unquote(u.password),"PGDATABASE":urllib.parse.unquote(u.path[1:]),
   "PGSSLMODE":urllib.parse.parse_qs(u.query).get("sslmode",["require"])[0],
   "PGOPTIONS":"-c default_transaction_read_only=on -c statement_timeout=15000","PGCONNECT_TIMEOUT":"8"}
q="""SELECT current_database(), md5(string_agg(id || chr(58) || checksum, chr(44) ORDER BY id))
FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;"""
print("Staged DIRECT_URL",u.hostname,subprocess.check_output(["psql","-XAt","-v","ON_ERROR_STOP=1","-c",q],env=e,text=True).strip())
'
```

## 4. Inspect the inbox scheduler

Check the site request log as well as the scheduler. A live `200` from the authorized POST confirms the request reached the route. The route isolates WhatsApp queue failures, so also verify a real sync record advances or check the web service for WhatsApp queue errors.

```bash
systemctl list-timers --all --no-pager
for owner in root showwork; do
  sudo crontab -u "$owner" -l 2>/dev/null | awk -v owner="$owner" \
    '/^[[:space:]]*#/ {next} /\/api\/cron\/social-inbox-auto-replies/ {
      if ($1 ~ /^@/) print owner, "schedule", $1;
      else print owner, "schedule", $1, $2, $3, $4, $5;
    }'
done
sudo grep -rl '/api/cron/social-inbox-auto-replies' /etc/cron.d /etc/systemd/system 2>/dev/null || true
sudo zcat -f /var/log/nginx/access.log* 2>/dev/null | awk \
  '$6=="\"POST" && $7=="/api/cron/social-inbox-auto-replies" {print $4,$5,"HTTP",$9}' | tail -20
sudo journalctl -u showwork-web --since '24 hours ago' --no-pager | awk \
  '/WhatsApp sync queue could not be processed/ {print $1,$2,$3,"WhatsApp sync queue error"}'
```

If a systemd timer owns the schedule, use `systemctl status <timer>.timer` and inspect the associated unit's journal. If the scheduler is external, verify its dashboard or logs. Configure one owner for the authorized POST to `https://useshowwork.com/api/cron/social-inbox-auto-replies` with `Authorization: Bearer $CRON_SECRET`. A VPS crontab or an HTTP scheduler with POST support can call the route. Do not print cron commands, request headers, or full environment values.

## 5. Raise the live HTTPS webhook limit

Use the active file and server block identified in step 1. The exact file may differ between the VPS and the example in the repository. Preserve the existing proxy settings. Set `client_max_body_size 3m;` in the matching webhook location if it has its own limit. If that block inherits the HTTPS server limit, set it in that server block while preserving any existing higher limits on other locations.

```bash
read -r -p 'Absolute path of the active HTTPS vhost from nginx -T: ' vhost
test -f "$vhost" && sudoedit "$vhost" &&
  sudo nginx -t && sudo systemctl reload nginx
head -c 3000000 /dev/zero | curl -sS --max-time 25 -X POST \
  -H 'Content-Type: application/octet-stream' --data-binary @- \
  https://useshowwork.com/api/webhooks/whatsapp/messaging -w '\nHTTP %{http_code}\n'
```

The unsigned probe should return `401` from Showwork. An Nginx `413` means the proxy still blocks the payload. The application enforces its own 3,000,000-byte cap.

## 6. Back up, migrate, and switch the release

Run from the staged, reviewed release directory. Confirm `node`, `pg_dump`, and `pg_restore` resolve in the production service environment. This backup runs against the same direct database URL as Prisma. It writes into a root-only directory and verifies the archive can be read without restoring it.

```bash
sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env /usr/bin/python3 -c '
import os,subprocess,tempfile,urllib.parse
os.umask(0o077)
u=urllib.parse.urlsplit(os.environ["DIRECT_URL"])
e={**os.environ,"PGHOST":u.hostname,"PGPORT":str(u.port or 5432),"PGUSER":urllib.parse.unquote(u.username),
   "PGPASSWORD":urllib.parse.unquote(u.password),"PGDATABASE":urllib.parse.unquote(u.path[1:]),
   "PGSSLMODE":urllib.parse.parse_qs(u.query).get("sslmode",["require"])[0],
   "PGOPTIONS":"-c default_transaction_read_only=on"}
file=tempfile.mkdtemp(prefix="showwork-prod-backup-",dir="/var/backups")+"/production.dump"
subprocess.run(["pg_dump","--format=custom","--file",file],env=e,check=True)
subprocess.run(["pg_restore","--exit-on-error","--file","/dev/null",file],check=True)
print("Verified backup:",file)
'

sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env --working-directory="$PWD" \
  /usr/local/bin/node ./node_modules/prisma/build/index.js migrate status
```

Stop if the pending list differs from the reviewed release. Expected on the database audited before this change, unless already applied:

- `20261215120000_whatsapp_coexistence_sync`
- `20261215140000_meta_data_lifecycle`

After successful backup verification and explicit release approval:

```bash
sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env --working-directory="$PWD" \
  /usr/local/bin/node ./node_modules/prisma/build/index.js migrate deploy &&
sudo systemd-run --quiet --wait --pipe --collect \
  -p EnvironmentFile=/etc/showwork/web.env --working-directory="$PWD" \
  /usr/local/bin/node ./node_modules/prisma/build/index.js migrate status
```

Generate Prisma Client in the release build and verify it matches the reviewed schema. Promote the built release to the checkout selected by the service's `WorkingDirectory`. After approving that switch, restart only the website service:

```bash
sudo systemctl restart showwork-web &&
sudo systemctl is-active showwork-web &&
curl -fsS -o /dev/null https://useshowwork.com/
```

Run the variable presence and format check against the new running process without displaying values:

```bash
sudo python3 - <<'PYRUNNING'
import pathlib, re, subprocess
pid = subprocess.check_output(["systemctl", "show", "-p", "MainPID", "--value", "showwork-web"], text=True).strip()
environment = dict(item.split(b"=", 1) for item in pathlib.Path(f"/proc/{pid}/environ").read_bytes().split(b"\0") if b"=" in item)
expected = b"WHATSAPP_APP_ID WHATSAPP_APP_SECRET WHATSAPP_WEBHOOK_VERIFY_TOKEN WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID WHATSAPP_TOKEN_ENCRYPTION_KEY CRON_SECRET DATABASE_URL DIRECT_URL NEXT_PUBLIC_APP_URL FACEBOOK_APP_ID FACEBOOK_APP_SECRET ADMIN_EMAILS".split()
for name in expected:
    print(name.decode(), "present" if environment.get(name) else "MISSING")
valid = all(environment.get(name) for name in expected)
valid = valid and environment.get(b"WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID") == b"1806703427075642"
valid = valid and bool(re.fullmatch(rb"[0-9A-Fa-f]{64}", environment.get(b"WHATSAPP_TOKEN_ENCRYPTION_KEY", b"")))
print("Running configuration valid:", valid)
raise SystemExit(not valid)
PYRUNNING
```

The Nginx reload at step 5 is independent. Keep rollback on a release that can decrypt existing WhatsApp credentials. Do not run a down migration or use `prisma db push` to roll back.

## 7. Register and test the new callbacks

For the relevant Facebook Login for Business and WhatsApp Embedded Signup Meta apps:

- Deauthorize callback URL — `https://useshowwork.com/api/meta/deauthorize`
- Data deletion callback URL — `https://useshowwork.com/api/meta/data-deletion`
- Keep WhatsApp's messaging and account lifecycle webhook at `https://useshowwork.com/api/webhooks/whatsapp/messaging`.
- Keep Instagram Login's existing callback settings.

The new callbacks accept signed form requests from the configured Facebook or WhatsApp app. When one Meta app provides both products, use the same URLs in that app. Test with Meta and an isolated test connection before enabling customer rollout. Exercise live WhatsApp send and receive, mobile app echoes, opted-in contact and history sync, denied history, account offboarding, and receipt status. Smoke-test existing Facebook and Instagram connections.

## Meta privacy review and retention

Assign staff ownership for the pending queue before registering the callbacks. An authenticated Showwork admin can use `GET /api/admin/meta-data-requests` to list pending requests. The endpoint is intended for authenticated admin tooling and exposes subscriber identifiers only to allowlisted staff. Use the usual admin session and same-origin requests for POST actions.

Meta's Facebook Login callback supplies an app-scoped person ID. A WhatsApp Embedded Signup business token can represent a system user. Reviewers must verify the mapping to the business, workspace, and WhatsApp customer where applicable. Unmapped legacy Facebook connections and WhatsApp system-user authorizations stay in review. A signed person ID alone does not justify erasing a Page or WABA.

- Ordinary offboarding clears credentials, staged sync data and contacts, and retires pending automation. Stored business conversations and leads remain under the existing retention policy and are hidden from the active inbox while disconnected.
- For a verified deletion on a disconnected WhatsApp connection, a same-origin admin POST can send `{"action":"ERASE_WHATSAPP_INBOX","id":"<receipt>","verified":true,"calendarId":"<workspace>","connectionId":"<connection>","phoneNumberId":"<Meta phone number ID>","participantId":"<verified WhatsApp number without +>"}`. Setting `participantId` to `null` is reserved for a verified whole-channel deletion request. This action deletes scoped conversations and linked CRM leads with their dependent records. It leaves other workspace channels and independently entered leads alone.
- Review Facebook data and any data outside the scoped WhatsApp inbox action through the established privacy process. Account for copies in backups under the backup retention policy.
- Only after completing the review and any required erasure, POST `{"id":"<receipt>","verified":true,"status":"COMPLETED"}`, or use `NO_DATA` when no matching data exists. Use `RETAINED` with `retentionReason` of `LEGAL`, `SECURITY`, or `ACCOUNTING` for a reviewed retention exception. The public receipt reflects that outcome and exposes no channel or customer identifiers. A closed review clears the raw Meta person ID from the request record.
