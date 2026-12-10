variable "name" {
  description = "Stack name. Prefixes every resource, so several stacks can live in one account."
  type        = string
  default     = "peekaboo"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,30}$", var.name))
    error_message = "Use 2-31 lowercase letters, digits or dashes, starting with a letter."
  }
}

variable "region" {
  type    = string
  default = "ca-central-1"
}

variable "availability_zone" {
  type    = string
  default = "ca-central-1a"
}

variable "bundle_id" {
  description = "Lightsail plan. micro_3_0 is 1 GB RAM / 2 vCPU, enough for many families."
  type        = string
  default     = "micro_3_0"
}

variable "blueprint_id" {
  type    = string
  default = "ubuntu_24_04"
}

variable "domain" {
  description = "Public host name. Empty means <ip-with-dashes>.sslip.io, which needs no DNS set-up."
  type        = string
  default     = ""
}

variable "manage_github" {
  description = "Write the deploy settings (environment variables and secrets) into the GitHub repository."
  type        = bool
  default     = true
}

variable "github_repository" {
  description = "owner/name of the repository whose Actions deploy this stack."
  type        = string
  default     = "arax-zaeimi/peekaboo"
}

variable "github_environment" {
  type    = string
  default = "production"
}

variable "github_oidc_subject" {
  description = "The `sub` claim GitHub puts in the deploy job's token. Empty: worked out from the repository (needs manage_github)."
  type        = string
  default     = ""
}

variable "create_oidc_provider" {
  description = "Create the account's GitHub OIDC provider. There is one per account: set false if another stack owns it."
  type        = bool
  default     = true
}
