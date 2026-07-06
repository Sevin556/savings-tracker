# variables.tf
# ---------------------------------------------------------------------------
# Inputs to this module. Each `variable` is like a function parameter: it has a
# type, a description, and often a default. You set the ones without defaults in
# terraform.tfvars (see terraform.tfvars.example). Referencing a variable
# elsewhere looks like `var.region`.
# ---------------------------------------------------------------------------

variable "region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "eu-west-1" # Ireland — closest cheap EU region.
}

variable "project_name" {
  description = "Name used for tagging and resource names."
  type        = string
  default     = "savings-tracker"
}

variable "instance_type" {
  description = <<-EOT
    EC2 instance size. The full stack (Next.js app + Keycloak + Postgres + Caddy)
    needs ~2 GB RAM. t3.small (2 GB) is the comfortable default. The free-tier
    t3.micro (1 GB) can work but is tight — the bootstrap adds a 2 GB swapfile to
    help. t3.medium (4 GB) if you want headroom.
  EOT
  type        = string
  default     = "t3.small"
}

variable "root_volume_gb" {
  description = "Size of the instance's root disk in GB (holds Docker images + data volumes)."
  type        = number
  default     = 20
}

variable "ssh_public_key_path" {
  description = "Path to your SSH PUBLIC key. Its matching private key is what you'll SSH with."
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "ssh_allowed_cidr" {
  description = <<-EOT
    CIDR range allowed to reach SSH (port 22). Strongly recommended to lock this
    to YOUR IP, e.g. "203.0.113.7/32" (find it with `curl ifconfig.me`). The
    default 0.0.0.0/0 means "the whole internet" — convenient but less safe.
  EOT
  type        = string
  default     = "0.0.0.0/0"
}

variable "route53_zone_name" {
  description = <<-EOT
    The domain whose Route 53 hosted zone ALREADY EXISTS, e.g. "example.com".
    Terraform looks it up and only adds the app/auth records into it — it does not
    create or modify the zone itself.
  EOT
  type        = string
}

variable "app_hostname" {
  description = "Full hostname for the app, inside the zone. E.g. app.example.com."
  type        = string
}

variable "auth_hostname" {
  description = "Full hostname for Keycloak, inside the zone. E.g. auth.example.com."
  type        = string
}

variable "acme_email" {
  description = "Email for Let's Encrypt certificate notices (optional; may be empty)."
  type        = string
  default     = ""
}

variable "git_repo_url" {
  description = <<-EOT
    HTTPS URL of the app repo the instance will `git clone` on first boot, e.g.
    https://github.com/you/savings-tracker.git . A public repo is simplest (no
    secrets live in the repo — they're in the gitignored .env). A private repo
    needs a deploy key (see README).
  EOT
  type        = string
}

variable "git_branch" {
  description = "Branch of the app repo to deploy."
  type        = string
  default     = "main"
}
