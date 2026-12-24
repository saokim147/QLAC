#!/bin/bash
# Uploads a dump of both databases to s3://<ops bucket>/backups/. Usage: backup.sh <label>
set -euo pipefail
export PATH="$PATH:/snap/bin"
cd "$(dirname "$(readlink -f "$0")")"

label=${1:-manual}
bucket=$(sed -n 's/^OPS_BUCKET=//p' .env)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

for db in Catalog keycloak; do
  # The single quotes are on purpose: the password variable exists only inside the container.
  # shellcheck disable=SC2016
  docker compose exec -T postgres sh -c 'PGPASSWORD=$POSTGRES_PASSWORD pg_dump -U postgres --format=custom "$0"' "$db" \
    > "$work/$db.dump"
  aws s3 cp --only-show-errors "$work/$db.dump" "s3://$bucket/backups/$stamp-$label/$db.dump"
done
echo "Backup $stamp-$label uploaded."
