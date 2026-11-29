# State lives in the bucket this configuration creates (state.tf). Bucket and region are passed at init time by
# scripts/bootstrap.sh, so nothing here is specific to one account. On the very first run the script sets this file
# aside, creates the bucket with local state, then moves the state here.
terraform {
  backend "s3" {
    key          = "bootstrap/terraform.tfstate"
    use_lockfile = true
    encrypt      = true
  }
}
