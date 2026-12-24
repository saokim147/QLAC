output "app_url" {
  value = "https://${local.app_host}"
}

output "server_ip" {
  description = "Point app.<domain> and auth.<domain> here if the domain is not in Route 53."
  value       = aws_eip.server.public_ip
}

output "instance_id" {
  value = aws_instance.server.id
}
