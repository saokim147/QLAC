#!/bin/bash
set -euo pipefail
export PATH="$PATH:/snap/bin"

release=$(cd "$(dirname "$0")" && pwd)
root=${QLAC_ROOT:-/opt/qlac}
cd "$release"
umask 077

exec 9>"$root/deploy.lock"
flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

region=$(sed -n 's/^AWS_REGION=//p' images.env)
aws ssm get-parameters-by-path --region "$region" --path /qlac/app --with-decryption --output json |
  jq -r '.Parameters[] | "\(.Name | split("/") | last)=\(.Value)"' > .env
cat images.env >> .env

if ! missing=$(docker compose config --quiet 2>&1) || grep -q 'variable is not set' <<<"$missing"; then
  echo "$missing" >&2
  exit 1
fi

registry=$(sed -n 's/^SERVER_IMAGE=//p' images.env | cut -d/ -f1)
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry"
docker compose pull --quiet

previous=$(readlink "$root/current" || true)
if [ -n "$previous" ]; then
  "$previous/backup.sh" before-deploy
fi

if docker compose up --detach --remove-orphans --wait --wait-timeout 420; then
  ln -sfn "$release" "$root/current"

  server_log=$(docker compose logs server)
  if grep -q 'Default admin bootstrap skipped' <<< "$server_log"; then
    auth_host=$(sed -n 's/^AUTH_HOST=//p' .env)
    curl --fail --silent --output /dev/null --retry 30 --retry-delay 5 --retry-all-errors \
      "https://$auth_host/realms/qlac" || echo "Keycloak is not reachable at https://$auth_host yet." >&2
    docker compose restart server
  fi

  in_use=$(grep -E '^(SERVER|KEYCLOAK)_IMAGE=' images.env | cut -d= -f2)
  docker image ls --filter "reference=$registry/qlac/*" --format '{{.Repository}}:{{.Tag}}' |
    grep -vxF "$in_use" | xargs -r docker image rm > /dev/null || true
  find "$root/releases" -mindepth 1 -maxdepth 1 ! -path "$release" ! -path "${previous:-none}" -exec rm -rf {} +
  echo "Release $(basename "$release") is running."
  exit 0
fi

echo "The new release did not become healthy:" >&2
docker compose ps --all --format '{{.Service}}: {{.State}} {{.Health}}' >&2
docker compose logs --no-color --tail 500 > "$root/failed-deploy.log" 2>&1 || true
echo "Its logs are on the server, in $root/failed-deploy.log." >&2
if [ -n "$previous" ]; then
  echo "Restoring $(basename "$previous")." >&2
  cd "$previous" && docker compose up --detach --remove-orphans --wait --wait-timeout 420 >&2
fi
exit 1
