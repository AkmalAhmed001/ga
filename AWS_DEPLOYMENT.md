# Guardian Angel — AWS Single-Instance Deployment & Daily POC Playbook

## 1. Pre-Push Local Verification
Run before every commit or container rebuild:
```bash
npm run lint
npx tsx --test src/intelligence/engine.test.ts src/intelligence/feeds.test.ts src/intelligence/v2.test.ts
npm run replay
```

## 2. AWS EC2 / Lightsail Setup (Data Strictly Separated from Code)
Provision a small persistent instance (`t4g.small` or `t3.small`) with an attached EBS volume mounted at `/var/data/guardian-angel`.

```bash
# 1. Create persistent host directories outside the Git repo
sudo mkdir -p /var/data/guardian-angel/backups /var/log/guardian-angel /opt/guardian-angel
sudo chown -R 1000:1000 /var/data/guardian-angel /var/log/guardian-angel

# 2. Clone repository into /opt/guardian-angel
cd /opt/guardian-angel
cp .env.example .env
# Edit .env to set GEMINI_API_KEY, ADMIN_SWEEP_TOKEN, and optional PROMPT_INTERRUPT_WEBHOOK_URL

# 3. Build and launch durable container (mounts /var/data/guardian-angel and /var/log/guardian-angel)
docker compose up -d --build

# 4. Verify health and live SQLite WAL persistence
curl -s http://127.0.0.1:3000/api/health
```

Daily code pushes never touch `/var/data/guardian-angel/bible.db`:
```bash
cd /opt/guardian-angel && git pull && docker compose up -d --build
```

## 3. Automated Daily S3 Backups
Configure AWS CLI credentials (or attach an IAM instance role with `s3:PutObject` to `s3://guardian-angel-backups/`), then add a nightly cron entry (`crontab -e`):
```cron
0 2 * * * DB_PATH=/var/data/guardian-angel/bible.db BACKUP_S3_BUCKET=s3://guardian-angel-backups /opt/guardian-angel/scripts/backup-sqlite-s3.sh >> /var/log/guardian-angel/backup.log 2>&1
```

## 4. CloudWatch Log Shipping
Forward Docker stdout (`[SWEEP_SUMMARY]` JSON lines) and `/var/log/guardian-angel/sweeps.jsonl` via the Amazon CloudWatch Agent or Docker `awslogs` driver so every sweep summary is searchable across restarts.

## 5. Daily 10-Minute POC Review (`npm run audit:daily`)
Run inside the container (or on host pointing `DB_PATH` & `LOG_PATH` at `/var/data/guardian-angel/bible.db` and `/var/log/guardian-angel/sweeps.jsonl`):
```bash
docker compose exec guardian-angel npm run audit:daily
```
Review the three sections output by `audit:daily`:
1. **Check 1 — Source & Quota Health**: Inspect `circuitOpen`, `degradedOrQuotaLimited`, and `geminiStatus`.
2. **Check 2 — Alert Calibration (`decision_audit`)**: Inspect `highSeveritySuppressed` (missed important developments) and `promptInterrupts` (any noisy urgent alerts).
3. **Check 3 — 3-User POC Scoreboard**: Confirm Timeliness, Relevance, Restraint (`cooldownSuppressed` / `noiseHeld`), and `nonAdvisoryComplianceViolations === 0` across `user_markets`, `user_pk_logistics`, and `user_pk_politics`.
