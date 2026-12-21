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

variable "manage_github" {
  description = "Write the bucket name and the server's keys into the GitHub environment the deploy reads."
  type        = bool
  default     = true
}

variable "github_repository" {
  description = "owner/name of the repository whose Actions deploy the app."
  type        = string
  default     = "arax-zaeimi/peekaboo"
}

variable "github_environment" {
  type    = string
  default = "production"
}

variable "force_destroy" {
  description = "Let `down` delete the bucket even when it still holds songs. Off by default: families' songs are theirs."
  type        = bool
  default     = false
}
