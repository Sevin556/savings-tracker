# savings-tracker-infra

Terraform to deploy the [Savings Tracker](https://github.com/you/savings-tracker)
Docker Compose stack (Next.js app + Keycloak + Postgres + Caddy) to a single
small **AWS EC2** instance, with HTTPS and DNS wired up automatically.

This repo is meant to be **read as much as run** — every `.tf` file is commented
to explain what each block does.

---

## What *is* Terraform? (the 2-minute version)

**Terraform is "infrastructure as code."** Instead of clicking around the AWS
console to create a server, a firewall, an IP, and DNS records by hand, you
**describe the end state you want** in text files (`.tf`), and Terraform makes
AWS match that description.

Key ideas:

- **Declarative.** You describe *what* should exist (an EC2 instance, a security
  group, two DNS records), not the step-by-step *how*. Terraform works out the
  order and the API calls.
- **Providers.** A provider is a plugin for one platform. We use the **AWS**
  provider. `terraform init` downloads it.
- **Resources vs data sources.** `resource` blocks are things Terraform
  **creates and owns** (and can later change or destroy). `data` blocks just
  **read** things that already exist (like your Route 53 zone or the latest
  Amazon Linux image).
- **State.** Terraform records what it created in a `terraform.tfstate` file so
  it knows, next time, what already exists and what changed. **Treat state as
  sensitive** and don't commit it (this repo's `.gitignore` handles that).
- **The loop.** You mostly run four commands:
  - `terraform init` — download the provider, set up the working dir (once).
  - `terraform plan` — a dry run: shows exactly what will be created/changed.
  - `terraform apply` — actually do it (asks for confirmation).
  - `terraform destroy` — tear it all back down.

Because it's declarative + tracked in state, you can tweak a variable, run
`plan`, and see precisely what will change before committing to it.

---

## What this deploys

```
                Route 53  (app.<domain> + auth.<domain>  ->  Elastic IP)
                                     │
                              ┌──────▼──────┐   EC2 t3.small, Amazon Linux 2023
                              │   Caddy      │   (auto HTTPS via Let's Encrypt)
                              │  :80  :443   │
                              └──┬───────┬───┘
                          app.  │       │ auth.
                          ┌─────▼─┐   ┌─▼─────────┐   ┌────────────┐
                          │  app  │   │ Keycloak  │──▶│ Postgres   │
                          │ :3000 │   │  :8080    │   │ (keycloak) │
                          └───────┘   └───────────┘   └────────────┘
       (all four run as Docker Compose services on the one instance)
```

Terraform creates: a key pair, a security group (SSH locked to your IP; 80/443
open), the EC2 instance, a static Elastic IP, and the two Route 53 A records. The
instance's **cloud-init** script then installs Docker, clones the app repo,
generates secrets, and runs `docker compose up`.

---

## Prerequisites

1. **An AWS account** and the **AWS CLI** configured locally:
   ```bash
   aws configure          # enter an IAM user's access key + secret, region
   ```
   The IAM user needs permission to manage EC2, Route 53, and (for the key pair)
   `ec2:ImportKeyPair`. For a personal account, an admin user is simplest.
2. **Terraform CLI** installed (`terraform -version`). See
   https://developer.hashicorp.com/terraform/install.
3. **An SSH key pair** (`~/.ssh/id_ed25519` + `.pub`). Create one if needed:
   `ssh-keygen -t ed25519`.
4. **A domain with an existing Route 53 hosted zone.** Terraform *reads* the zone
   and adds `app`/`auth` records into it — it does not create the zone or
   register the domain.
5. **This monorepo pushed to GitHub** so the instance can clone it (compose runs
   from the repo root; this `infra/` directory rides along). For a **private**
   repo the instance needs a **deploy key** and the SSH `git_repo_url` (see
   *Private repo* below). For a public repo the HTTPS URL works with no extra
   setup — no secrets live in the repo; they're generated on the box.

---

## Deploy

All Terraform commands run **from this `infra/` directory** (`cd infra` from the
repo root).

```bash
cp terraform.tfvars.example terraform.tfvars
# edit terraform.tfvars: your domain, hostnames, SSH key path, your IP, repo URL

terraform init      # one-time: downloads the AWS provider
terraform plan      # review what will be created (no changes made yet)
terraform apply     # type 'yes' to build it
```

After `apply`, Terraform prints the Elastic IP, the URLs, and next steps. Then:

1. **Wait a few minutes** for cloud-init to build and start everything:
   ```bash
   ssh ec2-user@<elastic_ip> 'sudo tail -f /var/log/cloud-init-output.log'
   ```
2. **Get the Keycloak admin password** (generated on the box, not in state):
   ```bash
   ssh ec2-user@<elastic_ip> 'sudo cat /root/DEPLOY_INFO.txt'
   ```
3. Open `https://auth.<domain>`, sign in to the admin console, switch to the
   **savings** realm, and create your user (set a password under *Credentials*).
4. Open `https://app.<domain>` and sign in.

DNS records are created for you; allow a short while for propagation and for
Caddy to obtain certificates on first request.

---

## Cost

Rough monthly estimate in eu-west-1 (check current AWS pricing):

| Item                        | ~Cost/month |
| --------------------------- | ----------- |
| EC2 `t3.small` (on-demand)  | ~$15        |
| 20 GB gp3 EBS volume        | ~$2         |
| Route 53 hosted zone        | ~$0.50      |
| Elastic IP (while attached) | free        |

**Free-tier note:** the 12-month free tier covers a `t3.micro` (1 GB RAM), not
`t3.small`. The full Keycloak stack is tight on 1 GB; the bootstrap adds a 2 GB
swapfile which *can* make `t3.micro` work, just slower. Set
`instance_type = "t3.micro"` in `terraform.tfvars` to try it.

Stopping (not terminating) the instance pauses compute charges but an
**unattached** Elastic IP starts costing a small hourly fee — so `terraform
destroy` when you're done rather than leaving a stopped box with a dangling EIP.

---

## Tear down

```bash
terraform destroy      # removes the instance, EIP, security group, DNS records
```

This deletes the instance and its Docker volumes — **your portfolio data and
Keycloak users go with it.** Back up `/opt/savings-tracker` (the libSQL file and
Postgres) first if you care about it.

---

## Security notes

- **Lock down SSH.** Set `ssh_allowed_cidr` to `<your-ip>/32`, not the default
  `0.0.0.0/0`. Find your IP with `curl ifconfig.me`.
- **Secrets never touch Terraform state.** `AUTH_SECRET`, the Keycloak client
  secret, DB and admin passwords are generated by the cloud-init script *on the
  instance* (`openssl rand`) and written to `/opt/savings-tracker/.env` +
  `/root/DEPLOY_INFO.txt`. They are not Terraform variables, so they never appear
  in `terraform.tfstate`.
- **Keep state private.** `terraform.tfstate` still describes your infra (IPs,
  resource ids). It's gitignored here. For a team, use a remote backend (below).

---

## Going further (optional)

- **Remote state (teams / durability).** For solo use, local `terraform.tfstate`
  is fine. For a team or to avoid losing state, add an S3 backend with a DynamoDB
  lock table:
  ```hcl
  terraform {
    backend "s3" {
      bucket         = "my-tf-state"
      key            = "savings-tracker/terraform.tfstate"
      region         = "eu-west-1"
      dynamodb_table = "my-tf-locks"
      encrypt        = true
    }
  }
  ```
- **Private repo.** The cloud-init auto-clone works out of the box only for a
  **public** repo. A private repo needs a read-only **deploy key** on the instance
  *before* it can clone — and a private key deliberately shouldn't live in
  Terraform state, so it isn't wired into the automation yet. Your options:
  - **Keep it public** — there are no secrets in the repo (they're generated on
    the box), so the HTTPS auto-clone just works. Simplest.
  - **Deploy key** — add a repo *Deploy key* (Settings → Deploy keys, read-only),
    use the SSH `git_repo_url`, and have the instance present that key. The clean
    way is to extend cloud-init to install a key you pass as a `sensitive`
    variable (accepting it then lives in your local, gitignored state). Ask and I
    can add that variable + the `known_hosts`/SSH wiring when you deploy.
- **Updating the app.** Cloud-init only runs on first boot. To deploy new code,
  SSH in and:
  ```bash
  cd /opt/savings-tracker && git pull && docker compose up -d --build
  ```
