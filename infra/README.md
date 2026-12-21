# Cloud set-up with Terraform

Everything Peekaboo runs on in AWS and GitHub is described here, so it can be brought up or taken down with one command.

| What | Where |
|---|---|
| Lightsail server (Ubuntu 24.04, `micro_3_0`), static IP, firewall | `stack/lightsail.tf` |
| SSH deploy key and the server's SSH host key (generated, so GitHub can pin the host before it exists) | `stack/lightsail.tf` |
| First-boot script: Docker, swap, automatic updates, SSH hardening, the app's `.env` | `stack/user-data.sh.tftpl` + `deploy/lightsail-launch.sh` |
| GitHub OIDC provider and the deploy role (may only change this server's firewall) | `stack/iam.tf` |
| GitHub `production` environment, its variables and secrets, the repository variable | `stack/github.tf` |
| Private, encrypted, versioned S3 bucket for Terraform's state | `bootstrap/main.tf` |

| Private, encrypted S3 bucket for the family song library, and the one IAM user the server uses to reach it | `songs/` (a separate state, run with `--module songs`) |

## Before you start

- [Terraform](https://developer.hashicorp.com/terraform/install) 1.10 or later.
- AWS credentials, for example `aws login` (any method the AWS SDK understands works).
- The GitHub CLI signed in (`gh auth login`) with admin rights on the repository, or `GITHUB_TOKEN` set.

## Commands

```bash
node scripts/infra.mjs plan             # what would change
node scripts/infra.mjs up               # create or update everything (shows the plan, asks first)
node scripts/infra.mjs up --deploy      # ...then run the GitHub deploy workflow
node scripts/infra.mjs output           # URL, IP, known_hosts line
node scripts/infra.mjs down             # delete everything the stack made (asks first)
node scripts/infra.mjs down --state     # ...and the state bucket too
```

`up` from nothing takes about a minute. The server then needs one or two more minutes to install Docker. After that, `gh workflow run ci-deploy.yml --ref main` (or any merge to main) puts the app on it. The address is `https://<ip-with-dashes>.sslip.io` unless you set `domain`.

To move a running server to a new name: point an A record for the name at the server (DNS only, not proxied, so TURN on port 3478 reaches it), then set the GitHub `production` variables `APP_DOMAIN` to the new name and `EXTRA_DOMAINS` to the old one, and deploy. Each deploy writes both into the server's `.env`; Caddy gets certificates for all of them. Keep the old name in `EXTRA_DOMAINS` while families still use it: devices keep their pairing per address, so dropping it makes them pair again.

**`down` is a reset.** It deletes the server and its data (every family's pairing) and releases the IP. A later `up` gets a new IP and so a new address, and families set their devices up again.

## The song bucket

The server keeps parents' uploaded songs in a private S3 bucket. It is a separate Terraform state, so it can be added to a running server without touching it:

```bash
node scripts/infra.mjs plan --module songs   # what would be made
node scripts/infra.mjs up --module songs     # the bucket, one IAM user that can only get, put and delete songs in it, and its key
```

`up` also writes `SONGS_BUCKET`, `SONGS_REGION` (variables) and `SONGS_ACCESS_KEY_ID`, `SONGS_SECRET_ACCESS_KEY` (secrets) into the GitHub `production` environment. The next deploy hands them to the server. Without them the server keeps songs on its data volume, so do this **before** the first deploy that has songs, or songs added earlier stay on the volume. `down --module songs` refuses while songs are in the bucket.

## Settings

Defaults are in `stack/variables.tf`. To change them for a stack, create `infra/stacks/<stack>.tfvars`, for example:

```hcl
domain    = "peekaboo.example.com"   # point its DNS A record at the `ip` output first
bundle_id = "small_3_0"
```

`--stack <name>` runs a separate copy with its own state (`stacks/<name>.tfstate` in the bucket) and resource names. A test copy that leaves GitHub alone:

```hcl
# infra/stacks/test.tfvars
manage_github        = false
create_oidc_provider = false   # the account's one GitHub OIDC provider belongs to the main stack
github_oidc_subject  = "repo:example/none:environment:none"
```

```bash
node scripts/infra.mjs up --stack test
node scripts/infra.mjs down --stack test
```

## Secrets

The Terraform state holds the deploy key, the server's host key and the TURN secret. It lives only in the S3 bucket, which blocks public access, requires TLS, and is encrypted and versioned. The same values go to the server (first boot) and to GitHub environment secrets. Anyone who can read the bucket can read them, so keep AWS access to the account owner.

## Rebuilding the server

```bash
node scripts/infra.mjs up -- -replace=aws_lightsail_instance.app
```

This keeps the static IP and address, but the new server starts with an empty database.
