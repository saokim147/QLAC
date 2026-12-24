#!/bin/bash
# Replaces both databases with a backup. Run on the server: restore.sh <backup name>
# List the names with: aws s3 ls s3://<ops bucket>/backups/
set -euo pipefail
export PATH="$PATH:/snap/bin"
cd "$(dirname "$(readlink -f "$0")")"

name=${1:?usage: restore.sh <backup name>}
bucket=$(sed -n 's/^OPS_BUCKET=//p' .env)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Download everything first, so a wrong name fails before anything is changed.
for db in Catalog keycloak; do
  aws s3 cp --only-show-errors "s3://$bucket/backups/$name/$db.dump" "$work/$db.dump"
done

# Runs a PostgreSQL client inside the container, where the password variable exists.
in_postgres() {
  # shellcheck disable=SC2016
  docker compose exec -T postgres sh -c 'PGPASSWORD=$POSTGRES_PASSWORD exec "$@"' sh "$@"
}

docker compose stop server keycloak
for db in Catalog keycloak; do
  in_postgres psql -U postgres -q -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" -c "CREATE DATABASE \"$db\"" < /dev/null
  in_postgres pg_restore -U postgres --dbname "$db" --exit-on-error < "$work/$db.dump"
done
docker compose up --detach --wait --wait-timeout 420
echo "Restored $name."
