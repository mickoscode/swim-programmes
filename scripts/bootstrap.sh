#!/usr/bin/env bash
# One-time (and any later change to terraform/bootstrap/ or to the settings it reads from site.config.json):
# applies the bootstrap Terraform from your computer.
#
#   ./scripts/bootstrap.sh          plan, then ask before applying
#   ./scripts/bootstrap.sh --yes    apply without asking (only after you have reviewed a plan)
#
# Needs: terraform >= 1.10, jq or node, AWS administrator credentials (any way the AWS CLI accepts) and a GitHub
# token that can administer this repository (defaults to `gh auth token`). See docs/setup.md.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
source "$root/scripts/lib/config.sh"

name=$(config app_name)
region=$(config aws_region)

: "${GITHUB_TOKEN:=$(gh auth token)}"
export GITHUB_TOKEN
export AWS_REGION="$region"

account_id=$(aws sts get-caller-identity --query Account --output text)
bucket="tfstate-${name}-${account_id}"
echo "App: ${name}   AWS account: ${account_id}   region: ${region}   state bucket: ${bucket}"
echo "GitHub repository: $(config github_owner)/$(config github_repo)"

cd "$root/terraform/bootstrap"
backend=(-backend-config="bucket=${bucket}" -backend-config="region=${region}")

if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
  echo "The state bucket does not exist yet: creating it first with local state."
  mv backend.tf backend.tf.off
  trap 'mv backend.tf.off backend.tf 2>/dev/null || true' EXIT
  terraform init -input=false -reconfigure
  terraform apply -input=false -auto-approve \
    -target=aws_s3_bucket.state -target=aws_s3_bucket_versioning.state
  mv backend.tf.off backend.tf
  trap - EXIT
  echo "Moving state into the bucket."
  terraform init -input=false -migrate-state -force-copy "${backend[@]}"
else
  terraform init -input=false -reconfigure "${backend[@]}"
fi

if [ "${1:-}" = "--yes" ]; then
  terraform apply -input=false -auto-approve
else
  planfile="${TMPDIR:-/tmp}/${name}-bootstrap.tfplan"
  terraform plan -input=false -out="$planfile"
  read -r -p "Apply this plan? [y/N] " answer
  if [ "$answer" = "y" ]; then terraform apply -input=false "$planfile"; fi
  rm -f "$planfile"
fi
