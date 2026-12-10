terraform {
  required_version = ">= 1.10"

  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    github = { source = "integrations/github", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
    tls    = { source = "hashicorp/tls", version = "~> 4.0" }
  }

  # Filled in by scripts/infra.mjs: the bucket from infra/bootstrap, one state file per stack.
  backend "s3" {
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { app = "peekaboo", stack = var.name, managed_by = "terraform" }
  }
}

# Uses GITHUB_TOKEN (scripts/infra.mjs takes it from `gh auth token`).
provider "github" {
  owner = local.github_owner
}
