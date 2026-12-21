output "bucket" {
  value = aws_s3_bucket.songs.bucket
}

output "region" {
  value = var.region
}
