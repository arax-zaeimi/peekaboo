# Deploying to AWS Lightsail

Every push to `main` (a merged pull request) runs the tests and, if they pass, deploys the new version. You can also deploy on demand from **Actions → CI and deploy → Run workflow**.

Live address: **https://16-55-109-26.sslip.io** (free hostname from [sslip.io](https://sslip.io), which maps to the server's IP; HTTPS certificates come from Let's Encrypt through Caddy).

## What exists in AWS

Account `588000509701`, region `ca-central-1` (Canada). Everything is tagged `app=peekaboo`.

| Resource | Name | Notes |
|---|---|---|
| Lightsail instance | `peekaboo` | Ubuntu 24.04, `micro_3_0` (1 GB RAM, 2 vCPU), about US$7/month, zone `ca-central-1a` |
| Static IP | `peekaboo-ip` | `16.55.109.26`. Free while attached; charged if left detached |
| Lightsail key pair | `peekaboo-deploy` | Public half of the deploy key |
| IAM OIDC provider | `token.actions.githubusercontent.com` | Lets GitHub Actions sign in without stored AWS keys |
| IAM role | `peekaboo-github-deploy` | Can only call `lightsail:PutInstancePublicPorts` on this one instance |

## Firewall

[firewall.json](firewall.json) is the whole firewall: HTTP/HTTPS, and the TURN relay ports. **SSH (22) is not open.** During a deploy, the workflow opens SSH to the GitHub runner's own IP (`/32`) only, deploys, then restores `firewall.json`, even if the deploy failed.

## How a deploy works

1. GitHub builds the Docker image on the runner and saves it to a file (no image registry needed).
2. The runner signs in to AWS through OIDC. The role trusts only this repository's `production` environment, by GitHub's immutable subject `repo:arax-zaeimi@57586819/peekaboo@1490273982:environment:production`, so a renamed or recreated repo cannot use it.
3. It opens SSH for its own IP, copies the image and config to `/opt/peekaboo/incoming`, and runs [remote-deploy.sh](remote-deploy.sh), which loads the image and restarts the stack with `docker compose up -d`, then waits for the health check.
4. It closes SSH and checks `https://<domain>/healthz`.

The `production` environment only accepts deployments from `main`.

### GitHub settings (environment `production`)

| Kind | Name | Value |
|---|---|---|
| Variable | `AWS_REGION` | `ca-central-1` |
| Variable | `LIGHTSAIL_INSTANCE` | `peekaboo` (also set repo-wide: the deploy job's `if:` runs before the environment is loaded) |
| Variable | `DEPLOY_HOST` | `16.55.109.26` |
| Variable | `APP_DOMAIN` | `16-55-109-26.sslip.io` |
| Variable | `AWS_DEPLOY_ROLE_ARN` | `arn:aws:iam::588000509701:role/peekaboo-github-deploy` |
| Secret | `DEPLOY_SSH_KEY` | Private deploy key (local copy: `~/.ssh/peekaboo_deploy` on the setup machine) |
| Secret | `DEPLOY_KNOWN_HOSTS` | The server's SSH host keys, so the runner refuses an impostor |

## On the server

`/opt/peekaboo/.env` (mode 600) holds `DOMAIN`, `PUBLIC_IP`, `TURN_SECRET` and `APP_TAG`. The TURN secret was generated on the server and has never left it. The family database is in the Docker volume `peekaboo_app-data`.

The server installs security updates itself and reboots at 04:00 UTC when an update needs it.

## Common tasks

**Look at the server.** Open SSH for your own IP only, then close it when done:

```bash
IP=$(curl -s https://checkip.amazonaws.com)
aws lightsail open-instance-public-ports --instance-name peekaboo --region ca-central-1 \
  --port-info fromPort=22,toPort=22,protocol=tcp,cidrs=$IP/32
ssh -i ~/.ssh/peekaboo_deploy ubuntu@16.55.109.26
cd /opt/peekaboo && docker compose ps && docker compose logs --tail 50 app
# when finished:
aws lightsail put-instance-public-ports --instance-name peekaboo --region ca-central-1 \
  --port-infos file://deploy/firewall.json
```

**Roll back.** Re-run the deploy workflow on an older commit, or revert the commit on `main`.

**Use a real domain.** Point an `A` record at `16.55.109.26`, set `DOMAIN` in `/opt/peekaboo/.env` and the `APP_DOMAIN` variable in GitHub, then deploy. Caddy gets the new certificate itself. Families' paired devices are tied to the address, so they would need to pair again on the new one.

**Rebuild the server from scratch.** Create an Ubuntu 24.04 instance with [lightsail-launch.sh](lightsail-launch.sh) as its launch script and the `peekaboo-deploy` key pair, attach `peekaboo-ip`, apply `firewall.json`, write `/opt/peekaboo/.env`, update the `DEPLOY_KNOWN_HOSTS` secret with the new host keys (`ssh-keyscan 16.55.109.26`), and run the workflow. The database is not backed up automatically.
