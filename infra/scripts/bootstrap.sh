#!/bin/bash
# One-time setup, run with an AWS admin login and the GitHub CLI signed in. Safe to run again: it keeps
# existing passwords. It creates the state bucket and GitHub roles, saves settings and generated
# passwords in Parameter Store, and sets up the GitHub repository. It does not create the server.
source "$(dirname "$0")/common.sh"
need aws gh jq openssl
load_account
gh auth status > /dev/null 2>&1 || die "Not signed in to GitHub. Run 'gh auth login' first."

echo "AWS account $ACCOUNT, region $AWS_REGION, repository $REPO"
read -rp "Email for cost alerts: " email
[[ $email == *@*.* ]] || die "That is not an email address."
read -rp "Domain (empty for a free sslip.io address): " domain
zone=""
if [ -n "$domain" ]; then
  read -rp "Route 53 hosted zone id (empty if DNS is elsewhere): " zone
fi
read -rp "Set this up? [y/N] " answer
[ "$answer" = y ] || die "Nothing was changed."

# An account can hold only one GitHub OIDC provider. Create it unless someone else's is there already.
provider="arn:aws:iam::$ACCOUNT:oidc-provider/token.actions.githubusercontent.com"
create_provider=true
if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$provider" > /dev/null 2>&1; then
  owned=$(aws cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id GitHubOidc \
    --query StackResourceDetail.PhysicalResourceId --output text 2> /dev/null || true)
  if [ -z "$owned" ]; then create_provider=false; fi
fi

echo "Creating the state bucket and GitHub roles..."
aws cloudformation deploy --stack-name "$STACK" --template-file "$INFRA_DIR/bootstrap/template.yaml" \
  --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset --tags project=qlac \
  --parameter-overrides "Repository=$REPO" "CreateOidcProvider=$create_provider"

save_setting() { # name value; an empty value removes the setting
  if [ -n "$2" ]; then
    aws ssm put-parameter --name "/qlac/infra/$1" --type SecureString --overwrite --value "$2" > /dev/null
  else
    aws ssm delete-parameters --names "/qlac/infra/$1" > /dev/null
  fi
}
make_secret() { # full parameter name; never replaces an existing value
  if [ -z "$(read_param "$1")" ]; then
    aws ssm put-parameter --name "$1" --type SecureString --value "$(openssl rand -hex 16)" > /dev/null
  fi
}

echo "Saving settings and generating passwords..."
monitors=$(aws ce get-anomaly-monitors --region us-east-1 --output json) ||
  die "Cost Explorer is not available yet. Open it once in the AWS console, wait up to a day, then run this again."
monitor=$(jq -r '[.AnomalyMonitors[] | select(.MonitorDimension == "SERVICE" and .MonitorName != "qlac-services")][0].MonitorArn // empty' <<< "$monitors")
save_setting alert_email "$email"
save_setting domain "$domain"
save_setting route53_zone_id "$zone"
save_setting anomaly_monitor_arn "$monitor"
make_secret /qlac/infra/state_passphrase
for name in POSTGRES_PASSWORD KEYCLOAK_ADMIN_PASSWORD KEYCLOAK_CLIENT_SECRET KEYCLOAK_ADMIN_API_SECRET \
  DEMO_USER_PASSWORD DEFAULT_ADMIN_PASSWORD; do
  make_secret "/qlac/app/$name"
done

echo "Setting up GitHub..."
# Infrastructure changes wait for your approval, and only main may ask for it.
gh api --method PUT "repos/$REPO/environments/aws-infra" --input - > /dev/null << JSON
{
  "reviewers": [{ "type": "User", "id": $(gh api user --jq .id) }],
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
}
JSON
branches=$(gh api "repos/$REPO/environments/aws-infra/deployment-branch-policies" --jq '.branch_policies[].name')
if ! grep -qx main <<< "$branches"; then
  gh api --method POST "repos/$REPO/environments/aws-infra/deployment-branch-policies" -f name=main > /dev/null
fi
gh secret set AWS_ACCOUNT_ID --repo "$REPO" --body "$ACCOUNT"
gh variable set AWS_REGION --repo "$REPO" --body "$AWS_REGION"
gh variable set AWS_DEPLOY_ENABLED --repo "$REPO" --body true

cat << DONE

Done. Nothing that costs money is running yet. To create the server (about 40 USD a month):
  1. gh workflow run infra.yml     then approve the "apply" job on GitHub
  2. gh workflow run deploy.yml    once that has finished
  3. infra/scripts/logins.sh       shows the address and passwords
To remove everything: infra/scripts/destroy.sh
DONE
