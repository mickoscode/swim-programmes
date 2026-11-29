# The application's infrastructure. Applied by CI (.github/workflows/terraform-apply.yml) as the ci-<app>-apply
# role, which can only create and change this app's resources (the CI roles, the bootstrap state and the GitHub
# settings live in ./bootstrap and are out of its reach). Every setting comes from site.config.json.
terraform {
  required_version = ">= 1.10.0"

  # Bucket and region are passed at init time (see docs/setup.md), so nothing here is specific to one account.
  backend "s3" {
    key          = "app/terraform.tfstate"
    use_lockfile = true
    encrypt      = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }

    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }

    random = {
      source  = "hashicorp/random"
      version = "~> 3.0"
    }
  }
}

# Credentials come from the environment: the workflow assumes a role through GitHub OIDC (no stored keys).
provider "aws" {
  region = local.config.aws_region

  default_tags {
    tags = {
      Project   = local.name
      ManagedBy = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}

locals {
  config     = jsondecode(file("${path.module}/../site.config.json"))
  account_id = data.aws_caller_identity.current.account_id

  # Everything the app owns is named <app_name>-*: that prefix is what the CI roles' permissions are limited to.
  name = local.config.app_name

  # Created by ./bootstrap. Every role made here must carry this boundary (the apply role cannot create one without).
  boundary_policy_arn = "arn:aws:iam::${local.account_id}:policy/ci-${local.name}-boundary"
  github_oidc_arn     = "arn:aws:iam::${local.account_id}:oidc-provider/token.actions.githubusercontent.com"
}
