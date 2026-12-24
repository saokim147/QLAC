#!/bin/bash
source "$(dirname "$0")/common.sh"

keep_setup=false
case "${1:-}" in
  "") ;;
  --keep-setup) keep_setup=true ;;
  *) die "Unknown option $1. The only option is --keep-setup." ;;
esac
need aws tofu jq gh
load_account

list_tagged() {
  local region
  for region in $(printf '%s\n' "$AWS_REGION" us-east-1 | sort -u); do
    aws resourcegroupstaggingapi get-resources --region "$region" --tag-filters Key=project,Values=qlac \
      --query 'ResourceTagMappingList[].ResourceARN' --output text | tr '\t' '\n'
  done | sed '/^$/d;/^None$/d' | sort -u
}

echo "AWS account $ACCOUNT, region $AWS_REGION. Resources tagged project=qlac:"
list_tagged | sed 's/^/  /'
echo
echo "This permanently deletes the server, its database, all uploaded images and all backups."
read -rp "Type 'destroy qlac' to continue: " answer
[ "$answer" = "destroy qlac" ] || die "Nothing was deleted."

if ! gh variable set AWS_DEPLOY_ENABLED --repo "$REPO" --body "$keep_setup"; then
  echo "Warning: could not switch off the GitHub workflows. Set AWS_DEPLOY_ENABLED to false yourself." >&2
fi

if [ -n "$(read_param /qlac/infra/state_passphrase)" ]; then
  "$(dirname "$0")/tofu.sh" destroy -input=false -auto-approve
else
  echo "No OpenTofu settings found, so there is no server to delete."
fi

if $keep_setup; then
  echo "Done. The setup was kept; run destroy.sh without options to remove it too."
  exit 0
fi

echo "Deleting passwords and settings..."
for path in /qlac/app /qlac/infra; do
  aws ssm get-parameters-by-path --path "$path" --query 'Parameters[].Name' --output text | tr '\t' '\n' |
    sed '/^$/d;/^None$/d' | xargs -r -n 10 aws ssm delete-parameters --names > /dev/null
done

echo "Deleting the state bucket and GitHub roles..."
if aws s3api head-bucket --bucket "$STATE_BUCKET" > /dev/null 2>&1; then
  while :; do
    batch=$(aws s3api list-object-versions --bucket "$STATE_BUCKET" --max-items 500 --output json |
      jq -c '{Objects: [(.Versions // [])[], (.DeleteMarkers // [])[] | {Key, VersionId}], Quiet: true}')
    [ "$(jq '.Objects | length' <<< "${batch:-"{}"}")" -gt 0 ] || break
    aws s3api delete-objects --bucket "$STATE_BUCKET" --delete "$batch" > /dev/null
  done
fi
aws cloudformation delete-stack --stack-name "$STACK"
aws cloudformation wait stack-delete-complete --stack-name "$STACK"
gh secret delete AWS_ACCOUNT_ID --repo "$REPO" || true

echo "Checking for leftovers..."
for _ in 1 2 3 4 5 6; do
  left=$(list_tagged | grep -v ':instance/' || true
    aws ec2 describe-instances --filters Name=tag:project,Values=qlac \
      Name=instance-state-name,Values=pending,running,stopping,stopped \
      --query 'Reservations[].Instances[].InstanceId' --output text)
  [ -n "$left" ] || break
  sleep 10
done
if [ -n "$left" ]; then
  echo "AWS still lists these. It can lag by up to an hour; if they are still there later, delete them by hand:"
  printf '%s\n' "$left"
  exit 1
fi
echo "Everything is gone. The last charges can take a day to show up on the bill."
