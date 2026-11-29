# -----------------------------------------------------------------------------------------------------------
# GitHub Actions -> AWS, with no stored keys (OpenID Connect).
#
# An AWS account can hold only one OIDC provider for GitHub. If the account already has one, set
# create_github_oidc_provider to false in site.config.json and it is only read, never changed. Either way, what
# each role may do is decided by the role's own trust policy below, which names this repository by immutable ID.
# -----------------------------------------------------------------------------------------------------------
resource "aws_iam_openid_connect_provider" "github" {
  count = local.config.create_github_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]

  lifecycle {
    # Other projects in the account may come to depend on it.
    prevent_destroy = true
  }
}

data "aws_iam_openid_connect_provider" "github" {
  count = local.config.create_github_oidc_provider ? 0 : 1
  url   = "https://token.actions.githubusercontent.com"
}

locals {
  oidc_provider_arn = one(concat(aws_iam_openid_connect_provider.github[*].arn, data.aws_iam_openid_connect_provider.github[*].arn))

  arn = {
    bucket   = "arn:aws:s3:::${local.name}-*"
    role     = "arn:aws:iam::${local.account_id}:role/${local.name}-*"
    table    = "arn:aws:dynamodb:${local.region}:${local.account_id}:table/${local.name}-*"
    function = "arn:aws:lambda:${local.region}:${local.account_id}:function:${local.name}-*"
    logs     = "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/lambda/${local.name}-*"

    cf_function     = "arn:aws:cloudfront::${local.account_id}:function/${local.name}-*"
    cf_distribution = "arn:aws:cloudfront::${local.account_id}:distribution/*"
    cf_oac          = "arn:aws:cloudfront::${local.account_id}:origin-access-control/*"
  }
}

# Ceiling for every role the app's Terraform creates (the deploy role, the Lambda execution role). Even if a policy
# attached to one of those roles were widened, it could still only do this, and only to this app's resources.
data "aws_iam_policy_document" "boundary" {
  statement {
    sid       = "AppBuckets"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"]
    resources = [local.arn.bucket, "${local.arn.bucket}/*"]
  }

  statement {
    sid = "AppTables"
    actions = [
      "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem",
      "dynamodb:Query", "dynamodb:BatchWriteItem",
    ]
    resources = [local.arn.table, "${local.arn.table}/index/*"]
  }

  statement {
    sid       = "AppFunctions"
    actions   = ["lambda:UpdateFunctionCode", "lambda:GetFunction", "lambda:GetFunctionConfiguration"]
    resources = [local.arn.function]
  }

  statement {
    sid       = "AppLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${local.arn.logs}:*"]
  }

  statement {
    sid       = "InvalidateSiteCache"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
    resources = [local.arn.cf_distribution]

    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Project"
      values   = [local.name]
    }
  }

  statement {
    sid       = "FindDistribution"
    actions   = ["cloudfront:ListDistributions"]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "boundary" {
  name        = "${local.ci_prefix}-boundary"
  description = "Permissions boundary for every role created by the ${local.name} app Terraform"
  policy      = data.aws_iam_policy_document.boundary.json
}

# -----------------------------------------------------------------------------------------------------------
# Plan role: read-only, for pull requests. Cannot change anything.
# -----------------------------------------------------------------------------------------------------------
resource "aws_iam_role" "plan" {
  name                 = "${local.ci_prefix}-plan"
  description          = "GitHub Actions (pull requests and main of ${local.config.github_owner}/${local.config.github_repo}) running terraform plan"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = local.oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = [
            "${local.oidc_subject_prefix}:pull_request",
            "${local.oidc_subject_prefix}:ref:refs/heads/main",
          ]
        }
      }
    }]
  })
}

data "aws_iam_policy_document" "plan" {
  statement {
    sid       = "ListState"
    actions   = ["s3:ListBucket", "s3:GetBucketLocation"]
    resources = [aws_s3_bucket.state.arn]
  }

  statement {
    sid       = "ReadAppState"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.state.arn}/app/*"]
  }

  # Configuration of the app's buckets, table, function and logs, but none of their data.
  statement {
    sid = "ReadAppResources"
    actions = [
      "s3:GetBucket*", "s3:GetAccelerateConfiguration", "s3:GetEncryptionConfiguration",
      "s3:GetLifecycleConfiguration", "s3:GetReplicationConfiguration", "s3:ListBucket", "s3:ListTagsForResource",
      "dynamodb:DescribeTable", "dynamodb:DescribeContinuousBackups", "dynamodb:DescribeTimeToLive", "dynamodb:ListTagsOfResource",
      "lambda:GetFunction", "lambda:GetFunctionConfiguration", "lambda:GetFunctionCodeSigningConfig", "lambda:GetPolicy",
      "lambda:ListVersionsByFunction", "lambda:ListTags", "lambda:GetFunctionConcurrency",
      "logs:ListTagsForResource", "logs:ListTagsLogGroup",
    ]
    resources = [local.arn.bucket, local.arn.table, local.arn.function, local.arn.logs, "${local.arn.logs}:*"]
  }

  statement {
    sid       = "ReadAppIam"
    actions   = ["iam:GetRole", "iam:GetRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListRoleTags"]
    resources = [local.arn.role]
  }

  # These services do not support resource-level permissions for reads. Read-only, and only metadata.
  statement {
    sid = "ReadUnscopableServices"
    actions = [
      "cloudfront:Get*", "cloudfront:List*", "cloudfront:Describe*",
      "apigateway:GET",
      "logs:DescribeLogGroups",
      "lambda:GetAccountSettings",
      "sts:GetCallerIdentity",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "plan" {
  name   = "terraform-plan"
  role   = aws_iam_role.plan.id
  policy = data.aws_iam_policy_document.plan.json
}

# -----------------------------------------------------------------------------------------------------------
# Apply role: write access to this app's resources only. Assumable only by the apply job of the
# terraform-production environment (which needs the administrator's approval) on main.
# -----------------------------------------------------------------------------------------------------------
resource "aws_iam_role" "apply" {
  name                 = "${local.ci_prefix}-apply"
  description          = "GitHub Actions apply job (environment terraform-production of ${local.config.github_owner}/${local.config.github_repo})"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = local.oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "${local.oidc_subject_prefix}:environment:${github_repository_environment.terraform_production.environment}"
        }
      }
    }]
  })
}

data "aws_iam_policy_document" "apply" {
  # Only the app's state: the bootstrap state (which describes these very roles) is out of reach.
  statement {
    sid       = "ListState"
    actions   = ["s3:ListBucket", "s3:GetBucketLocation"]
    resources = [aws_s3_bucket.state.arn]
  }

  statement {
    sid       = "WriteAppState"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.state.arn}/app/*"]
  }

  statement {
    sid     = "AppResources"
    actions = ["s3:*", "dynamodb:*", "lambda:*", "logs:*"]
    resources = [
      local.arn.bucket, "${local.arn.bucket}/*", local.arn.table, "${local.arn.table}/*",
      local.arn.function, local.arn.logs, "${local.arn.logs}:*",
    ]
  }

  # The API is only ever reached through API Gateway: no public function addresses.
  statement {
    sid       = "NoFunctionUrls"
    effect    = "Deny"
    actions   = ["lambda:CreateFunctionUrlConfig", "lambda:UpdateFunctionUrlConfig"]
    resources = ["*"]
  }

  # Roles the app creates must carry the boundary, so no role created by CI can ever exceed it.
  statement {
    sid       = "CreateBoundedRoles"
    actions   = ["iam:CreateRole"]
    resources = [local.arn.role]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.boundary.arn]
    }
  }

  # Inline policies only: the app never needs to attach managed policies.
  statement {
    sid = "ManageAppRoles"
    actions = [
      "iam:GetRole", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
      "iam:UpdateRole", "iam:UpdateRoleDescription", "iam:UpdateAssumeRolePolicy", "iam:DeleteRole",
      "iam:PutRolePolicy", "iam:GetRolePolicy", "iam:DeleteRolePolicy",
      "iam:TagRole", "iam:UntagRole", "iam:ListRoleTags",
    ]
    resources = [local.arn.role]
  }

  statement {
    sid       = "PassAppRolesToLambda"
    actions   = ["iam:PassRole"]
    resources = [local.arn.role]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["lambda.amazonaws.com"]
    }
  }

  statement {
    sid = "ReadUnscopableServices"
    actions = [
      "cloudfront:Get*", "cloudfront:List*", "cloudfront:Describe*",
      "logs:DescribeLogGroups",
      "lambda:GetAccountSettings", "lambda:ListFunctions",
      "sts:GetCallerIdentity",
    ]
    resources = ["*"]
  }

  statement {
    sid = "CloudFrontFunctions"
    actions = [
      "cloudfront:CreateFunction", "cloudfront:UpdateFunction", "cloudfront:DeleteFunction",
      "cloudfront:PublishFunction", "cloudfront:TestFunction",
      "cloudfront:TagResource", "cloudfront:UntagResource",
    ]
    resources = [local.arn.cf_function]
  }

  # Origin access controls have generated IDs and no tags, so they cannot be limited further than the account.
  statement {
    sid       = "CloudFrontOriginAccess"
    actions   = ["cloudfront:CreateOriginAccessControl", "cloudfront:UpdateOriginAccessControl", "cloudfront:DeleteOriginAccessControl"]
    resources = [local.arn.cf_oac]
  }

  # Distributions: a new one must be tagged as this app's; only distributions tagged so can be changed.
  statement {
    sid       = "CreateOwnDistribution"
    actions   = ["cloudfront:CreateDistribution", "cloudfront:TagResource"]
    resources = [local.arn.cf_distribution]

    condition {
      test     = "StringEquals"
      variable = "aws:RequestTag/Project"
      values   = [local.name]
    }
  }

  statement {
    sid = "ManageOwnDistribution"
    actions = [
      "cloudfront:UpdateDistribution", "cloudfront:DeleteDistribution", "cloudfront:TagResource",
      "cloudfront:UntagResource", "cloudfront:CreateInvalidation",
    ]
    resources = [local.arn.cf_distribution]

    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Project"
      values   = [local.name]
    }
  }

  # Stops another project's tagged distribution being re-tagged as this app's and then changed.
  statement {
    sid       = "NeverRetagOthers"
    effect    = "Deny"
    actions   = ["cloudfront:TagResource", "cloudfront:UntagResource"]
    resources = [local.arn.cf_distribution]

    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Project"
      values   = [local.name]
    }

    condition {
      test     = "Null"
      variable = "aws:ResourceTag/Project"
      values   = ["false"]
    }
  }

  statement {
    sid     = "AppApiGateway"
    actions = ["apigateway:*"]
    resources = [
      "arn:aws:apigateway:${local.region}::/apis",
      "arn:aws:apigateway:${local.region}::/apis/*",
      "arn:aws:apigateway:${local.region}::/tags/*",
    ]
  }

  # API Gateway cannot be limited by name in IAM: only APIs tagged as this app's can be changed.
  statement {
    sid       = "OnlyOwnApis"
    effect    = "Deny"
    actions   = ["apigateway:PUT", "apigateway:PATCH", "apigateway:DELETE", "apigateway:POST"]
    resources = ["arn:aws:apigateway:*::/apis/*"]

    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Project"
      values   = [local.name]
    }
  }

  # Belt and braces: nothing, however it is phrased above, may edit any pipeline role or lift a boundary.
  statement {
    sid     = "ProtectCi"
    effect  = "Deny"
    actions = ["iam:*"]
    resources = [
      "arn:aws:iam::${local.account_id}:role/ci-*",
      "arn:aws:iam::${local.account_id}:policy/ci-*",
      "arn:aws:iam::${local.account_id}:oidc-provider/*",
    ]
  }

  statement {
    sid       = "NeverRemoveBoundary"
    effect    = "Deny"
    actions   = ["iam:DeleteRolePermissionsBoundary", "iam:PutRolePermissionsBoundary"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "apply" {
  name   = "terraform-apply"
  role   = aws_iam_role.apply.id
  policy = data.aws_iam_policy_document.apply.json
}
