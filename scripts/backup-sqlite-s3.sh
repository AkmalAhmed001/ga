#!/usr/bin/env bash
# Nightly online SQLite WAL backup & encrypted S3 snapshot script for AWS EC2 / Lightsail
# Example crontab entry (runs daily at 02:00 UTC):
#   0 2 * * * /opt/guardian-angel/scripts/backup-sqlite-s3.sh >> /var/log/guardian-angel/backup.log 2>&1

set -euo pipefail

DB_PATH="${DB_PATH:-/var/data/guardian-angel/bible.db}"
BACKUP_DIR="${BACKUP_DIR:-/var/data/guardian-angel/backups}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%F)"
TARGET_FILE="${BACKUP_DIR}/bible-${STAMP}.db"

mkdir -p "${BACKUP_DIR}"

if [[ ! -f "${DB_PATH}" ]]; then
  echo "[BACKUP] ERROR: SQLite database not found at ${DB_PATH}" >&2
  exit 1
fi

# Online WAL-safe backup via sqlite3 .backup command
sqlite3 "${DB_PATH}" ".timeout 5000" ".backup '${TARGET_FILE}'"
gzip -f "${TARGET_FILE}"
ARCHIVE_FILE="${TARGET_FILE}.gz"

echo "[BACKUP] Created snapshot ${ARCHIVE_FILE}"

if [[ -n "${BACKUP_S3_BUCKET}" ]]; then
  aws s3 cp "${ARCHIVE_FILE}" "${BACKUP_S3_BUCKET%/}/bible-${STAMP}.db.gz" --sse AES256
  echo "[BACKUP] Uploaded encrypted snapshot to ${BACKUP_S3_BUCKET%/}/bible-${STAMP}.db.gz"
else
  echo "[BACKUP] BACKUP_S3_BUCKET not set; retaining local backup only."
fi

# Prune local snapshots older than RETENTION_DAYS
find "${BACKUP_DIR}" -name "bible-*.db.gz" -type f -mtime +"${RETENTION_DAYS}" -delete
