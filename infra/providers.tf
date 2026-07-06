# providers.tf
# ---------------------------------------------------------------------------
# Configures the AWS provider (the plugin declared in versions.tf). The only
# thing it needs here is which region to build in.
#
# CREDENTIALS ARE NOT PUT HERE. Terraform picks them up the same way the AWS
# CLI does — from `aws configure` (~/.aws/credentials), or the AWS_ACCESS_KEY_ID
# / AWS_SECRET_ACCESS_KEY environment variables, or an instance role. Never hard-
# code access keys in a .tf file; they'd end up committed to git.
# ---------------------------------------------------------------------------

provider "aws" {
  region = var.region

  # Tags applied to (almost) every taggable resource this provider creates, so
  # everything is easy to find and clean up in the AWS console.
  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "terraform"
    }
  }
}
