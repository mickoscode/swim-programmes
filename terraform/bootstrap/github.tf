# The GitHub settings of this repository, as code. Nothing outside this one repository is managed.
# The repository must already exist (you created or cloned it), so it is imported rather than created.
import {
  to = github_repository.this
  id = local.config.github_repo
}

data "github_user" "owner" {
  username = local.config.github_owner
}

data "github_user" "admin" {
  username = local.config.github_admin_user
}

locals {
  public_repo = local.config.github_repo_visibility == "public"

  # Status checks that must pass before a pull request can merge. Each is a job name in .github/workflows/; jobs
  # that do not apply to a change are reported as skipped, which counts as passing.
  required_checks = [
    "Validate site",
    "Store tests",
    "Browser tests",
    "Terraform validate",
    "Terraform security scan",
    "Terraform plan",
  ]
}

resource "github_repository" "this" {
  name         = local.config.github_repo
  description  = local.config.tagline
  visibility   = local.config.github_repo_visibility
  has_issues   = true
  has_projects = false
  has_wiki     = false

  # Squash merges only: one commit per pull request, a linear history on main.
  allow_squash_merge          = true
  allow_merge_commit          = false
  allow_rebase_merge          = false
  squash_merge_commit_title   = "PR_TITLE"
  squash_merge_commit_message = "PR_BODY"

  allow_auto_merge       = true
  allow_update_branch    = true
  delete_branch_on_merge = true

  # Free for public repositories only.
  dynamic "security_and_analysis" {
    for_each = local.public_repo ? [1] : []

    content {
      secret_scanning {
        status = "enabled"
      }

      secret_scanning_push_protection {
        status = "enabled"
      }
    }
  }

  archive_on_destroy = true

  lifecycle {
    prevent_destroy = true
  }
}

resource "github_repository_vulnerability_alerts" "this" {
  repository = github_repository.this.name
  enabled    = true
}

resource "github_repository_dependabot_security_updates" "this" {
  repository = github_repository.this.name
  enabled    = true

  depends_on = [github_repository_vulnerability_alerts.this]
}

# Workflows get a read-only token unless a job asks for more, and cannot approve pull requests.
resource "github_workflow_repository_permissions" "this" {
  repository                       = github_repository.this.name
  default_workflow_permissions     = "read"
  can_approve_pull_request_reviews = false
}

# Which actions workflows may use: GitHub's own, plus exactly the third party ones this repository needs, all pinned
# to a commit (which is also enforced). A pull request cannot pull in any other action.
resource "github_actions_repository_permissions" "this" {
  repository           = github_repository.this.name
  enabled              = true
  allowed_actions      = "selected"
  sha_pinning_required = true

  allowed_actions_config {
    github_owned_allowed = true
    verified_allowed     = false
    patterns_allowed = [
      "hashicorp/setup-terraform@*",
      "terraform-linters/setup-tflint@*",
      "aquasecurity/trivy-action@*",
      "aquasecurity/setup-trivy@*",
      "aws-actions/configure-aws-credentials@*",
    ]
  }
}

# Workflows from forks and first time contributors wait for the owner's approval before they run anything.
# (The GitHub provider has no resource for this setting yet, so it is applied through the API.)
resource "terraform_data" "fork_pr_approval" {
  count            = local.public_repo ? 1 : 0
  triggers_replace = ["all_external_contributors", github_repository.this.name]

  provisioner "local-exec" {
    environment = { REPO = "${local.config.github_owner}/${github_repository.this.name}" }
    # The token goes to curl on stdin, so it never appears in the process list.
    command = "printf 'header = \"Authorization: Bearer %s\"' \"$GITHUB_TOKEN\" | curl -fsS -K - -X PUT -H 'Accept: application/vnd.github+json' \"https://api.github.com/repos/$REPO/actions/permissions/fork-pr-contributor-approval\" -d '{\"approval_policy\":\"all_external_contributors\"}'"
  }
}

# The protected branch. No bypass actors: nobody, including the administrator, can push straight to main.
# No approval count is required because the administrator is usually the only reviewer (GitHub does not let
# anyone approve their own pull request); the required checks are the gate.
resource "github_repository_ruleset" "main" {
  repository  = github_repository.this.name
  name        = "main"
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion                = true
    non_fast_forward        = true
    required_linear_history = true

    pull_request {
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = true
      require_code_owner_review         = false
      require_last_push_approval        = false
      required_review_thread_resolution = true
    }

    # A pull request that introduces a serious code scanning alert cannot merge, and neither can one that has not
    # been scanned. (Code scanning, like the workflow that runs it, is free for public repositories only.)
    dynamic "required_code_scanning" {
      for_each = local.public_repo ? [1] : []

      content {
        required_code_scanning_tool {
          tool                      = "CodeQL"
          alerts_threshold          = "errors"
          security_alerts_threshold = "medium_or_higher"
        }
      }
    }

    required_status_checks {
      strict_required_status_checks_policy = false

      dynamic "required_check" {
        for_each = local.required_checks

        content {
          context = required_check.value
        }
      }
    }
  }
}

# Release tags cannot be moved or deleted once made.
resource "github_repository_ruleset" "tags" {
  repository  = github_repository.this.name
  name        = "release-tags"
  target      = "tag"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/tags/v*"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true
    update           = true
  }
}

# The Terraform apply job runs in this environment, so it waits for the administrator's approval and only main can
# use it. The AWS apply role trusts this environment and nothing else.
resource "github_repository_environment" "terraform_production" {
  repository          = github_repository.this.name
  environment         = "terraform-production"
  can_admins_bypass   = false
  prevent_self_review = false

  reviewers {
    users = [data.github_user.admin.id]
  }

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "terraform_production_main" {
  repository     = github_repository.this.name
  environment    = github_repository_environment.terraform_production.environment
  branch_pattern = "main"
}

# Non-secret values the workflows need. There are no secrets in this repository at all.
resource "github_actions_variable" "this" {
  for_each = {
    APP_NAME            = local.name
    AWS_REGION          = local.region
    AWS_ACCOUNT_ID      = local.account_id
    AWS_PLAN_ROLE_ARN   = aws_iam_role.plan.arn
    AWS_APPLY_ROLE_ARN  = aws_iam_role.apply.arn
    TF_STATE_BUCKET     = local.state_bucket_name
    OIDC_SUBJECT_PREFIX = local.oidc_subject_prefix
  }

  repository    = github_repository.this.name
  variable_name = each.key
  value         = each.value
}
