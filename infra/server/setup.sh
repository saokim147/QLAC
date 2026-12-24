#!/bin/bash
# Runs once, when the server is first created. App versions arrive later through deploy.sh.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# 2 GB of swap, so a short memory peak slows the server down instead of killing a container.
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

apt-get update
apt-get install -y docker.io docker-compose-v2 jq
snap install aws-cli --classic

mkdir -p /opt/qlac/releases
chmod 700 /opt/qlac

# Nightly at 01:00 in Vietnam. Does nothing until the first deploy.
cat > /etc/cron.d/qlac-backup <<'CRON'
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/snap/bin
0 18 * * * root [ -e /opt/qlac/current ] && /opt/qlac/current/backup.sh nightly 2>&1 | logger -t qlac-backup
CRON

touch /opt/qlac/ready
