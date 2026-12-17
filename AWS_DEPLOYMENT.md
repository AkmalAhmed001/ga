# Guardian Angel — AWS Single-Instance Deployment & Daily POC Playbook

Single instance only: the scheduler runs inside the app and SQLite is a local file, so never run two copies against the same data directory.

## 1. Pre-Push Local Verification
Run before every commit or container rebuild (CI runs the same steps plus a Docker image build):
```bash
npm ci
npm run lint
npm test
npm run build
npm run replay
```

## 2. AWS EC2 / Lightsail Setup (Data Strictly Separated from Code)
Provision a small persistent instance (`t4g.small` or `t3.small`) with an attached EBS volume mounted at `/var/data/guardian-angel`.

**Security group:** allow inbound 80 and 443 from anywhere (HTTPS), and 22 only from your own IP. Do **not** open port 3000: the app listens on `127.0.0.1` only.

```bash
# 1. Create persistent host directories outside the Git repo (the container runs as uid 1000)
sudo mkdir -p /var/data/guardian-angel/backups /var/log/guardian-angel /opt/guardian-angel
sudo chown -R 1000:1000 /var/data/guardian-angel /var/log/guardian-angel

# 2. Clone repository into /opt/guardian-angel and create .env
cd /opt/guardian-angel
cp .env.example .env
# Required: ADMIN_SWEEP_TOKEN (openssl rand -hex 32). In production the server refuses to start without it.
# Optional: GEMINI_API_KEY, webhooks. For HTTPS also set DOMAIN, ENABLE_HSTS=true (see section 3).

# 3. Build and launch (add --profile tls for automatic HTTPS, section 3)
docker compose up -d --build

# 4. Verify health
curl -s http://127.0.0.1:3000/api/health
```

Daily code pushes never touch `/var/data/guardian-angel/bible.db`:
```bash
cd /opt/guardian-angel && git pull && docker compose up -d --build
```

### 2b. Full-Time AI Synthesis with Amazon Bedrock (AWS Credits + Zero API Keys)
Guardian Angel supports a pluggable LLM provider layer (`LLM_PROVIDER=bedrock|gemini|auto`) so you can run full-time unattended Stage-1 and Stage-2 synthesis entirely on **AWS credits** via an EC2 IAM Instance Role—no long-lived API keys required:

1. Attach an IAM role to your EC2 instance with least-privilege Bedrock invoke permissions:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["bedrock:InvokeModel"],
         "Resource": [
           "arn:aws:bedrock:*::foundation-model/*",
           "arn:aws:bedrock:*:*:inference-profile/*"
         ]
       }
     ]
   }
   ```
2. Configure `.env` for **100% Amazon Bedrock** (or set `LLM_PROVIDER=auto` + `GEMINI_API_KEY` for Gemini primary with automatic Bedrock failover on 429 quota):
   ```bash
   LLM_PROVIDER=bedrock
   AWS_BEDROCK_REGION=us-east-1
   BEDROCK_MODEL_STAGE1=us.amazon.nova-pro-v1:0
   BEDROCK_MODEL_STAGE2=us.amazon.nova-lite-v1:0
   # Automatic sweeps default to AI synthesis enabled when LLM_PROVIDER=bedrock,
   # bounded strictly by DAILY_LLM_CALL_CAP and queueHash caching:
   DAILY_LLM_CALL_CAP=150
   # Recommended SEC EDGAR fair-access contact header:
   SEC_EDGAR_USER_AGENT="GuardianAngelIntelligence/2.0 (you@yourdomain.com)"
   ```
3. Verify the active LLM provider routing and daily budget counter via `/api/health`:
   ```bash
   curl -s http://127.0.0.1:3000/api/health | jq '.llmProvider'
   ```

## 3. HTTPS (required before real users log in)
User tokens and the admin token are sent in request headers, so never serve the app over plain HTTP on the internet.

**Option A — bundled Caddy (automatic Let's Encrypt certificate):**
1. Point a DNS `A` record for your domain at the instance's public IP.
2. In `.env` set `DOMAIN=your.domain.example` and `ENABLE_HSTS=true`. Leave `TRUST_PROXY` empty (defaults to 1 proxy).
3. `docker compose --profile tls up -d --build`

**Option B — AWS Application Load Balancer / your own proxy:** terminate TLS there and forward to `127.0.0.1:3000` (or set `BIND_ADDR` to a private interface). Keep `TRUST_PROXY=1`, or the number of proxies in front of the app.

**Never expose port 3000 directly.** If clients reach the app without a proxy, set `TRUST_PROXY=0`; otherwise anyone can spoof `X-Forwarded-For` to get around the rate limits and the failed-login lockout.

## 4. Backups and Restore
`scripts/backup-sqlite-s3.sh` takes an online WAL-safe snapshot, **verifies it with `PRAGMA integrity_check`**, compresses it, and prunes snapshots older than `RETENTION_DAYS` (default 14). Run it nightly from the host (the container has `sqlite3` but no AWS CLI):

```cron
0 2 * * * cd /opt/guardian-angel && docker compose exec -T guardian-angel ./scripts/backup-sqlite-s3.sh >> /var/log/guardian-angel/backup.log 2>&1
```

Copy the verified snapshots off the machine. Attach an IAM instance role with `s3:PutObject` on your backup bucket only, install the AWS CLI on the host, and add:
```cron
30 2 * * * aws s3 sync /var/data/guardian-angel/backups s3://YOUR-BUCKET/guardian-angel/ --sse AES256 >> /var/log/guardian-angel/backup.log 2>&1
```
(Running `backup-sqlite-s3.sh` directly on the host with `BACKUP_S3_BUCKET=s3://YOUR-BUCKET` also uploads; that needs `sqlite3` and the AWS CLI installed on the host.)

**Restore** (the current database is moved aside, never deleted; a snapshot that fails the integrity check is refused). Needs `sqlite3` on the host:
```bash
cd /opt/guardian-angel
docker compose stop guardian-angel
./scripts/restore-sqlite.sh /var/data/guardian-angel/backups/bible-YYYY-MM-DD.db.gz   # or download from S3 first
docker compose start guardian-angel
curl -s http://127.0.0.1:3000/api/health
```
Do one test restore on a scratch instance before you rely on the backups.

## 5. CloudWatch Log Shipping
Forward Docker stdout (`[SWEEP_SUMMARY]` JSON lines) and `/var/log/guardian-angel/sweeps.jsonl` via the Amazon CloudWatch Agent or Docker `awslogs` driver so every sweep summary is searchable across restarts.

## 6. Daily 10-Minute POC Review (`npm run audit:daily`)
Run inside the container (or on host pointing `DB_PATH` & `LOG_PATH` at `/var/data/guardian-angel/bible.db` and `/var/log/guardian-angel/sweeps.jsonl`):
```bash
docker compose exec guardian-angel npm run audit:daily
```
Review the three sections output by `audit:daily`:
1. **Check 1 — Source & Quota Health**: Inspect `circuitOpen`, `degradedOrQuotaLimited`, and `geminiStatus`.
2. **Check 2 — Alert Calibration (`decision_audit`)**: Inspect `highSeveritySuppressed` (missed important developments) and `promptInterrupts` (any noisy urgent alerts).
3. **Check 3 — 3-User POC Scoreboard**: Confirm Timeliness, Relevance, Restraint (`cooldownSuppressed` / `noiseHeld`), and `nonAdvisoryComplianceViolations === 0` across `user_markets`, `user_pk_logistics`, and `user_pk_politics`.
