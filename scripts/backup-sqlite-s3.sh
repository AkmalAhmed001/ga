#!/usr/bin/env bash
# Nightly online SQLite WAL backup & encrypted S3 snapshot script.
# Run inside the container (recommended; sqlite3 is installed there) or on the host (needs sqlite3 + aws cli):
#   0 2 * * * cd /opt/guardian-angel && docker compose exec -T guardian-angel ./scripts/backup-sqlite-s3.sh >> /var/log/guardian-angel/backup.log 2>&1
# The container has no AWS CLI, so set BACKUP_S3_BUCKET only when running on the host; otherwise copy the
# local snapshots in /var/data/guardian-angel/backups to S3 from the host (see AWS_DEPLOYMENT.md section 3).

set -euo pipefail

DB_PATH="${DB_PATH:-/var/data/guardian-angel/bible.db}"
BACKUP_DIR="${BACKUP_DIR:-/var/data/guardian-angel/backups}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%F)"
TARGET_FILE="${BACKUP_DIR}/bible-${STAMP}.db"

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "[BACKUP] ERROR: sqlite3 is not installed" >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

if [[ ! -f "${DB_PATH}" ]]; then
  echo "[BACKUP] ERROR: SQLite database not found at ${DB_PATH}" >&2
  exit 1
fi

# Online WAL-safe backup via sqlite3 .backup command
rm -f "${TARGET_FILE}"
sqlite3 "${DB_PATH}" ".timeout 5000" ".backup '${TARGET_FILE}'"

# A backup that cannot be opened is worthless: verify before compressing or uploading.
CHECK="$(sqlite3 "${TARGET_FILE}" "PRAGMA integrity_check;")"
if [[ "${CHECK}" != "ok" ]]; then
  echo "[BACKUP] ERROR: integrity check failed for ${TARGET_FILE}: ${CHECK}" >&2
  rm -f "${TARGET_FILE}"
  exit 1
fi

gzip -f "${TARGET_FILE}"
ARCHIVE_FILE="${TARGET_FILE}.gz"

echo "[BACKUP] Created verified snapshot ${ARCHIVE_FILE}"

if [[ -n "${BACKUP_S3_BUCKET}" ]]; then
  aws s3 cp "${ARCHIVE_FILE}" "${BACKUP_S3_BUCKET%/}/bible-${STAMP}.db.gz" --sse AES256
  echo "[BACKUP] Uploaded encrypted snapshot to ${BACKUP_S3_BUCKET%/}/bible-${STAMP}.db.gz"
else
  echo "[BACKUP] BACKUP_S3_BUCKET not set; retaining local backup only."
fi

# Prune local snapshots older than RETENTION_DAYS
find "${BACKUP_DIR}" -name "bible-*.db.gz" -type f -mtime +"${RETENTION_DAYS}" -delete
