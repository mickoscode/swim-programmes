# The only value not in site.config.json: it contains GitHub's numeric IDs, which bootstrap looks up and publishes as
# the Actions variable OIDC_SUBJECT_PREFIX (the workflows pass it in as TF_VAR_github_oidc_subject_prefix).
variable "github_oidc_subject_prefix" {
  description = "GitHub's immutable OIDC subject prefix for this repository (bootstrap output oidc_subject_prefix)."
  type        = string

  validation {
    condition     = can(regex("^repo:[^:*?]+$", var.github_oidc_subject_prefix))
    error_message = "Must look like repo:<owner>@<id>/<repo>@<id>, with no wildcards."
  }
}
