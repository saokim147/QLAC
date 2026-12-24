#!/bin/bash
# Runs OpenTofu with the state bucket, state encryption and settings filled in.
# Example: infra/scripts/tofu.sh plan
source "$(dirname "$0")/common.sh"
need aws tofu jq
load_account

settings=$(aws ssm get-parameters-by-path --path /qlac/infra --with-decryption --output json)
setting() { jq -r --arg name "/qlac/infra/$1" '.Parameters[] | select(.Name == $name) | .Value' <<< "$settings"; }

passphrase=$(setting state_passphrase)
[ -n "$passphrase" ] || die "No settings in $AWS_REGION. Run infra/scripts/bootstrap.sh first."

export TF_VAR_region=$AWS_REGION
for name in alert_email domain route53_zone_id anomaly_monitor_arn; do
  value=$(setting "$name")
  if [ -n "$value" ]; then export "TF_VAR_$name=$value"; fi
done

# State and plan files are encrypted before they leave this machine.
TF_ENCRYPTION=$(cat << HCL
key_provider "pbkdf2" "main" {
  passphrase = "$passphrase"
}
method "aes_gcm" "main" {
  keys = key_provider.pbkdf2.main
}
state {
  method   = method.aes_gcm.main
  enforced = true
}
plan {
  method   = method.aes_gcm.main
  enforced = true
}
HCL
)
export TF_ENCRYPTION

tofu -chdir="$INFRA_DIR" init -input=false -reconfigure \
  -backend-config="bucket=$STATE_BUCKET" -backend-config="region=$AWS_REGION" > /dev/null
exec tofu -chdir="$INFRA_DIR" "$@"
