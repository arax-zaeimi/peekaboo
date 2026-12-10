# The deploy settings the CI workflow reads (.github/workflows/ci-deploy.yml).
# Only when manage_github is true: a test stack leaves GitHub alone.

data "github_repository" "app" {
  count     = var.manage_github ? 1 : 0
  full_name = var.github_repository
}

data "github_user" "owner" {
  count    = var.manage_github ? 1 : 0
  username = local.github_owner
}

resource "github_repository_environment" "deploy" {
  count       = var.manage_github ? 1 : 0
  repository  = local.github_repo
  environment = var.github_environment

  # Only main may deploy.
  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "main" {
  count          = var.manage_github ? 1 : 0
  repository     = local.github_repo
  environment    = github_repository_environment.deploy[0].environment
  branch_pattern = "main"
}

locals {
  github_variables = {
    APP_DOMAIN          = local.domain
    AWS_DEPLOY_ROLE_ARN = aws_iam_role.deploy.arn
    AWS_REGION          = var.region
    DEPLOY_HOST         = aws_lightsail_static_ip.app.ip_address
    LIGHTSAIL_INSTANCE  = aws_lightsail_instance.app.name
  }
  github_secrets = {
    DEPLOY_KNOWN_HOSTS = local.known_host
    DEPLOY_SSH_KEY     = tls_private_key.deploy.private_key_openssh
  }
}

resource "github_actions_environment_variable" "deploy" {
  for_each      = var.manage_github ? local.github_variables : {}
  repository    = local.github_repo
  environment   = github_repository_environment.deploy[0].environment
  variable_name = each.key
  value         = each.value
}

resource "github_actions_environment_secret" "deploy" {
  for_each        = var.manage_github ? nonsensitive(toset(keys(local.github_secrets))) : toset([])
  repository      = local.github_repo
  environment     = github_repository_environment.deploy[0].environment
  secret_name     = each.key
  plaintext_value = local.github_secrets[each.key]
}

# The deploy job checks this repository-level variable before it starts, so a
# fork or a repository without a server never tries to deploy.
resource "github_actions_variable" "instance" {
  count         = var.manage_github ? 1 : 0
  repository    = local.github_repo
  variable_name = "LIGHTSAIL_INSTANCE"
  value         = aws_lightsail_instance.app.name
}
