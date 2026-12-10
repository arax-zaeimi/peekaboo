# GitHub Actions signs in to AWS with OIDC (no AWS keys stored in GitHub). The
# role may only change this one instance's firewall: the deploy job opens SSH
# to its own IP for the duration of a deploy, then closes it again.

locals {
  github_owner = split("/", var.github_repository)[0]
  github_repo  = split("/", var.github_repository)[1]

  # GitHub's immutable subject: repo:<owner>@<owner-id>/<repo>@<repo-id>:environment:<env>
  github_subject = var.github_oidc_subject != "" ? var.github_oidc_subject : (
    var.manage_github
    ? "repo:${local.github_owner}@${data.github_user.owner[0].id}/${local.github_repo}@${data.github_repository.app[0].repo_id}:environment:${var.github_environment}"
    : ""
  )

  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn
}

resource "aws_iam_openid_connect_provider" "github" {
  count           = var.create_oidc_provider ? 1 : 0
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 0 : 1
  url   = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_role" "deploy" {
  name        = "${var.name}-github-deploy"
  description = "GitHub Actions deploys ${var.name}: may only change the instance firewall."

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = local.oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = local.github_subject
        }
      }
    }]
  })

  lifecycle {
    precondition {
      condition     = local.github_subject != ""
      error_message = "Set github_oidc_subject when manage_github is false."
    }
  }
}

resource "aws_iam_role_policy" "firewall_only" {
  name = "lightsail-firewall-only"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lightsail:PutInstancePublicPorts"
      Resource = aws_lightsail_instance.app.arn
    }]
  })
}
