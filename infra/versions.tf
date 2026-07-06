# versions.tf
# ---------------------------------------------------------------------------
# The `terraform {}` block pins the tool and provider versions so that everyone
# who runs this code (and future-you) gets the same behaviour. Terraform reads
# EVERY .tf file in this directory and merges them, so splitting config across
# files (versions / providers / variables / main / outputs) is purely for human
# readability — the order and filenames don't matter to Terraform.
# ---------------------------------------------------------------------------

terraform {
  # Require a reasonably modern Terraform CLI.
  required_version = ">= 1.6.0"

  # Providers are plugins that know how to talk to a specific API (here, AWS).
  # Terraform downloads them during `terraform init`. The `~> 5.0` constraint
  # means "any 5.x version" — new features, no surprise major-version breaks.
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}
