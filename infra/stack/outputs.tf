output "url" {
  value = "https://${local.domain}"
}

output "ip" {
  value = aws_lightsail_static_ip.app.ip_address
}

output "instance" {
  value = aws_lightsail_instance.app.name
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "known_host" {
  description = "Line for ~/.ssh/known_hosts."
  value       = local.known_host
}
