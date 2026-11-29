# Bootstrap: the one piece of infrastructure CI cannot apply, because CI depends on it.
#
#   * the private S3 bucket that holds Terraform state (for this directory and for ../)
#   * the IAM roles GitHub Actions assumes (plan = read-only, apply = write, limited to this app's resources)
#   * the GitHub settings of THIS repository (settings, branch ruleset, environment, Actions variables)
#
# Applied from an administrator's computer with scripts/bootstrap.sh (see docs/setup.md). Every setting comes from
# site.config.json at the repository root.

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }

    github = {
      source  = "integrations/github"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = local.region

  default_tags {
    tags = {
      Project   = local.name
      ManagedBy = "terraform-bootstrap"
    }
  }
}

# Authenticates with the GITHUB_TOKEN environment variable (scripts/bootstrap.sh sets it).
provider "github" {
  owner = local.config.github_owner
}

data "aws_caller_identity" "current" {}

locals {
  config     = jsondecode(file("${path.module}/../../site.config.json"))
  name       = local.config.app_name
  region     = local.config.aws_region
  account_id = data.aws_caller_identity.current.account_id

  # The app owns everything named <app_name>-*. The state bucket and the CI roles deliberately do NOT start with
  # that prefix, so the roles CI uses can never edit themselves, their boundary or the state of this directory.
  state_bucket_name = "tfstate-${local.name}-${local.account_id}"
  ci_prefix         = "ci-${local.name}"

  # GitHub's immutable OIDC subject: includes the owner and repository IDs, so a renamed or re-created repository
  # can never inherit these roles.
  oidc_subject_prefix = "repo:${local.config.github_owner}@${data.github_user.owner.id}/${local.config.github_repo}@${github_repository.this.repo_id}"
}

# Fails early, with a clear message, on a name AWS would reject later.
resource "terraform_data" "config_check" {
  lifecycle {
    precondition {
      condition     = can(regex("^[a-z][a-z0-9-]{1,36}[a-z0-9]$", local.name))
      error_message = "site.config.json app_name must be 3 to 38 lower case letters, digits or dashes, starting with a letter."
    }

    precondition {
      condition     = !startswith(local.name, "ci-") && !startswith(local.name, "tfstate-")
      error_message = "app_name must not start with ci- or tfstate- (those prefixes are reserved for the pipeline)."
    }
  }
}
