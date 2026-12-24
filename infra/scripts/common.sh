#!/bin/bash
# shellcheck disable=SC2034 # the variables are used by the scripts that source this file
# Shared by the scripts in this folder; not run directly.
set -euo pipefail

STACK=qlac-bootstrap
REPO=${QLAC_REPO:-saokim147/QLAC}
export AWS_REGION=${AWS_REGION:-ap-southeast-1}
export AWS_DEFAULT_REGION=$AWS_REGION
export AWS_PAGER=""
INFRA_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

die() { echo "Error: $*" >&2; exit 1; }

need() {
  local tool
  for tool in "$@"; do
    command -v "$tool" > /dev/null || die "'$tool' is not installed."
  done
}

# Sets ACCOUNT, or stops if there is no AWS login.
load_account() {
  ACCOUNT=$(aws sts get-caller-identity --query Account --output text 2> /dev/null) ||
    die "Not signed in to AWS. Run 'aws login' or 'aws configure' first."
  STATE_BUCKET="qlac-tofu-state-$ACCOUNT-$AWS_REGION"
}

# Prints one Parameter Store value, or nothing if it does not exist.
read_param() {
  aws ssm get-parameters --names "$1" --with-decryption --query 'Parameters[0].Value' --output text |
    sed '/^None$/d'
}
