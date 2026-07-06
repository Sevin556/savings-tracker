---
name: deploy
description: Deploy this app — run the full stack locally with Docker Compose, or provision it to AWS with the Terraform in the separate savings-tracker-infra repo. Use when the user wants to deploy, ship, run the container stack, stand up the server, or push infra changes. Encodes the prerequisites and the pre-deploy verification gate.
---

# Deploy the savings tracker

The whole stack (Next.js app + Keycloak + Postgres + Caddy) runs via Docker
Compose from this repo's root. The AWS provisioning is a **separate repo**,
`savings-tracker-infra` (its cloud-init clones this app repo and runs compose).

## Always run the pre-deploy gate first

```bash
npx tsc --noEmit && npm run test && npm run build     # app (this repo)
```
CI (`.github/workflows/ci.yml`) runs this on push too. The infra repo has its own
`terraform fmt -check && terraform validate` CI.

## Local / self-host (Docker Compose)

```bash
cp .env.deploy.example .env      # fill in hostnames + let secrets be generated
docker compose up -d --build
```
- Image base is `node:24-slim` (glibc — required for the libSQL native binding;
  never alpine).
- Services: `app`, `keycloak`, `keycloak-db` (Postgres), `caddy` (auto-HTTPS).
- Hostnames (`APP_HOST`/`AUTH_HOST`) must resolve to the host for Caddy certs.

## AWS (Terraform — in the `savings-tracker-infra` repo)

Clone/enter that repo, then:
```bash
cp terraform.tfvars.example terraform.tfvars   # then edit it
terraform init
terraform plan
terraform apply
```
Fill `terraform.tfvars`:
- `route53_zone_name` — a hosted zone that **already exists**; Terraform adds
  `app`/`auth` A records into it.
- `ssh_allowed_cidr` — **lock to your IP** (`curl ifconfig.me` + `/32`).
- `git_repo_url` — **this app repo** (cloud-init clones it and runs compose from root).
- `app_hostname`, `auth_hostname`, `ssh_public_key_path`.

After apply:
- Secrets are generated **on the instance** (never in Terraform state). Read the
  Keycloak admin password: `ssh ec2-user@<eip> 'sudo cat /root/DEPLOY_INFO.txt'`.
- Create your user in the Keycloak admin console (`savings` realm), then sign in.
- **Private app repo:** the EC2 clone needs a deploy key — see the infra repo's README.
- Tear down with `terraform destroy` (this deletes the box and its data volumes —
  back up `/opt/savings-tracker` first if you care about the data).

Full detail + a Terraform primer: **the `savings-tracker-infra` repo's README**.
