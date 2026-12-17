#!/usr/bin/env bash
# Restore the Guardian Angel SQLite database from a snapshot made by backup-sqlite-s3.sh.
# Run on the HOST with the app stopped:
#   docker compose stop guardian-angel
#   ./scripts/restore-sqlite.sh /var/data/guardian-angel/backups/bible-2026-12-17.db.gz
#   docker compose start guardian-angel
# The current database is never deleted: it is moved aside to bible.db.pre-restore-<timestamp>.

set -euo pipefail

SNAPSHOT="${1:-}"
DB_PATH="${DB_PATH:-/var/data/guardian-angel/bible.db}"

if [[ -z "${SNAPSHOT}" || ! -f "${SNAPSHOT}" ]]; then
  echo "Usage: $0 <snapshot.db.gz | snapshot.db>" >&2
  exit 1
fi
if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "[RESTORE] ERROR: sqlite3 is not installed" >&2
  exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT
CANDIDATE="${WORK}/restore.db"

if [[ "${SNAPSHOT}" == *.gz ]]; then
  gzip -dc "${SNAPSHOT}" > "${CANDIDATE}"
else
  cp "${SNAPSHOT}" "${CANDIDATE}"
fi

CHECK="$(sqlite3 "${CANDIDATE}" "PRAGMA integrity_check;")"
if [[ "${CHECK}" != "ok" ]]; then
  echo "[RESTORE] ERROR: snapshot failed integrity check: ${CHECK}" >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
if [[ -f "${DB_PATH}" ]]; then
  mv "${DB_PATH}" "${DB_PATH}.pre-restore-${STAMP}"
  echo "[RESTORE] Moved current database to ${DB_PATH}.pre-restore-${STAMP}"
fi
# Stale WAL/SHM files from the old database must not be replayed onto the restored one.
rm -f "${DB_PATH}-wal" "${DB_PATH}-shm"

mkdir -p "$(dirname "${DB_PATH}")"
cp "${CANDIDATE}" "${DB_PATH}"
echo "[RESTORE] Restored ${SNAPSHOT} to ${DB_PATH}"
