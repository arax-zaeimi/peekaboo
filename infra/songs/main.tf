# Where the family songs (MP3 files) are kept: one private bucket that only the Peekaboo server can use.
# Devices never get an address for it; the server checks the family on every play (src/server/routes-songs.ts).

data "aws_caller_identity" "me" {}

locals {
  github_owner = split("/", var.github_repository)[0]
  github_repo  = split("/", var.github_repository)[1]
  bucket       = "${var.name}-songs-${data.aws_caller_identity.me.account_id}"
}

resource "aws_s3_bucket" "songs" {
  bucket        = local.bucket
  force_destroy = var.force_destroy
}

resource "aws_s3_bucket_public_access_block" "songs" {
  bucket                  = aws_s3_bucket.songs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "songs" {
  bucket = aws_s3_bucket.songs.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "songs" {
  bucket = aws_s3_bucket.songs.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# Nothing may talk to the bucket without TLS.
data "aws_iam_policy_document" "tls_only" {
  statement {
    sid       = "TlsOnly"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.songs.arn, "${aws_s3_bucket.songs.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "songs" {
  bucket     = aws_s3_bucket.songs.id
  policy     = data.aws_iam_policy_document.tls_only.json
  depends_on = [aws_s3_bucket_public_access_block.songs]
}

# The server runs on Lightsail, which has no instance role, so it signs in with the key of one user
# that can only read, write and delete songs in this bucket: it cannot list the bucket or touch anything else.
resource "aws_iam_user" "server" {
  name = "${var.name}-songs-server"
}

data "aws_iam_policy_document" "server" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.songs.arn}/*"]
  }
}

resource "aws_iam_user_policy" "server" {
  name   = "songs-bucket"
  user   = aws_iam_user.server.name
  policy = data.aws_iam_policy_document.server.json
}

resource "aws_iam_access_key" "server" {
  user = aws_iam_user.server.name
}

# The deploy workflow (.github/workflows/ci-deploy.yml) sends these to the server's settings.
resource "github_actions_environment_variable" "songs" {
  for_each = var.manage_github ? {
    SONGS_BUCKET = aws_s3_bucket.songs.bucket
    SONGS_REGION = var.region
  } : {}
  repository    = local.github_repo
  environment   = var.github_environment
  variable_name = each.key
  value         = each.value
}

resource "github_actions_environment_secret" "songs" {
  for_each        = var.manage_github ? toset(["SONGS_ACCESS_KEY_ID", "SONGS_SECRET_ACCESS_KEY"]) : toset([])
  repository      = local.github_repo
  environment     = var.github_environment
  secret_name     = each.key
  plaintext_value = each.key == "SONGS_ACCESS_KEY_ID" ? aws_iam_access_key.server.id : aws_iam_access_key.server.secret
}
