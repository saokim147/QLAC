# QLAC demo on AWS

One ARM server (`t4g.medium`, Singapore) runs Traefik, QLAC, Keycloak, PostgreSQL and Redis in Docker Compose. Images are stored in S3. Estimated cost: about 40 USD a month while it runs.

| Part | Where |
|---|---|
| AWS resources (OpenTofu) | `infra/*.tf` |
| State bucket and GitHub roles (CloudFormation, needed before OpenTofu) | `infra/bootstrap/template.yaml` |
| What runs on the server | `QLAC.AppHost/DeploymentStack.cs`; `aspire publish` turns it into a Compose file |
| Scripts that run on the server | `infra/server/` |
| Scripts you run | `infra/scripts/` |
| Workflows | `.github/workflows/infra.yml` (plan, approve, apply) and `deploy.yml` (test, build, ship `main`) |

## Set it up

You need an AWS admin login (`aws login`), the GitHub CLI signed in as a repository admin, `jq` and `openssl`.

```bash
infra/scripts/bootstrap.sh       # asks for an alert email and an optional domain
gh workflow run infra.yml        # then approve the "apply" job on GitHub; this creates the server
gh workflow run deploy.yml       # after that, every merge to main deploys by itself
infra/scripts/logins.sh          # address and passwords
```

AWS may email you to confirm the cost alerts. To use another region, set `AWS_REGION` for every script.

Without a domain, the address looks like `https://app.1-2-3-4.sslip.io`. With a domain outside Route 53, point `app.<domain>` and `auth.<domain>` at the `server_ip` output before the first deploy. Changing the domain later needs a wipe first: Keycloak stores the address when it is set up.

## Delete everything

```bash
infra/scripts/destroy.sh               # everything: server, data, backups, passwords, state, GitHub roles
infra/scripts/destroy.sh --keep-setup  # server and all data; keeps the setup so it can be recreated
```

Both ask you to type `destroy qlac`, and **there is no undo**: backups are deleted too. They need `tofu` 1.10 or later on your machine. The full wipe also switches off the workflows, so a later merge cannot recreate anything, and ends by listing whatever AWS still has with the tag `project=qlac`.

To pause instead, stop the `qlac` instance in EC2. The disk and address still cost about 7 USD a month.

## Cost limits

| When | What happens |
|---|---|
| More than 3 USD in a day | Email |
| 45 USD in a month, or a forecast above 50 | Email |
| 50 USD in a month | Email |
| Unusual spending on any AWS service | Email |
| 75 USD in a month | AWS stops the server; the data stays |

The amounts are in `variables.tf`. They count the **whole AWS account**, so other projects in it can trigger them. AWS has no hard cap and its billing data is hours old, so the bill can pass a limit before anything happens. After an automatic stop, start the instance again in EC2.

## Backups

Both databases are saved to the `qlac-ops-…` bucket every night and before each deploy, and kept for 14 days. Uploaded images and sign-in sessions are not included. To restore, open a shell with `aws ssm start-session --target <instance id>` and run:

```bash
sudo -i
bucket=$(sed -n 's/^OPS_BUCKET=//p' /opt/qlac/current/.env)
aws s3 ls "s3://$bucket/backups/"
/opt/qlac/current/restore.sh <backup name>
```

## Good to know

- A failed deploy goes back to the previous version. The GitHub log is public, so it only names the services that failed. Their logs are on the server: open a shell as under Backups and read `/opt/qlac/failed-deploy.log`. Database migrations are not undone, so an older version may need the `before-deploy` backup.
- The passwords in Parameter Store are read when the databases are first created. Changing one there later breaks the login to the existing database.
- Losing `/qlac/infra/state_passphrase` makes the OpenTofu state unreadable.
- The Keycloak admin console is blocked from the internet. Manage users in QLAC itself.
- The database lives on the server's disk, so `ignore_changes` in `server.tf` stops a newer Ubuntu image or an edited `setup.sh` from replacing the server. Edits to `setup.sh` therefore only reach a newly created server.
