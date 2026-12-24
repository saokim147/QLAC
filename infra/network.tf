# One public subnet. No NAT gateway or load balancer: each costs more per month than it is worth here.

resource "aws_vpc" "main" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = "qlac" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "qlac" }
}

resource "aws_subnet" "public" {
  vpc_id     = aws_vpc.main.id
  cidr_block = "10.20.1.0/24"
  tags       = { Name = "qlac-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "qlac-public" }

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "server" {
  name        = "qlac-server"
  description = "Web traffic only. Admin access goes through SSM, so there is no SSH port."
  vpc_id      = aws_vpc.main.id
}

# Port 80 is needed for certificate checks and to redirect visitors to HTTPS.
resource "aws_vpc_security_group_ingress_rule" "web" {
  for_each = toset(["80", "443"])

  security_group_id = aws_security_group.server.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = tonumber(each.key)
  to_port           = tonumber(each.key)
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.server.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_eip" "server" {
  domain = "vpc"
  tags   = { Name = "qlac" }
}

locals {
  use_domain  = var.domain != ""
  base_domain = local.use_domain ? var.domain : "${replace(aws_eip.server.public_ip, ".", "-")}.sslip.io"
  app_host    = "app.${local.base_domain}"
  auth_host   = "auth.${local.base_domain}"
}

resource "aws_route53_record" "public" {
  for_each = local.use_domain && var.route53_zone_id != "" ? toset(["app", "auth"]) : toset([])

  zone_id = var.route53_zone_id
  name    = "${each.key}.${var.domain}"
  type    = "A"
  ttl     = 300
  records = [aws_eip.server.public_ip]
}
