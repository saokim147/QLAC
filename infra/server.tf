data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id"
}

resource "aws_instance" "server" {
  ami                         = data.aws_ssm_parameter.ubuntu.insecure_value
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.server.id]
  iam_instance_profile        = aws_iam_instance_profile.server.name
  associate_public_ip_address = true
  user_data                   = file("${path.module}/server/setup.sh")

  # "unlimited" is the T4g default and bills extra CPU. "standard" slows down under long load instead.
  credit_specification {
    cpu_credits = "standard"
  }

  metadata_options {
    http_tokens = "required"
    # Containers are one network hop further away, and the server container needs the role for S3.
    http_put_response_hop_limit = 2
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 30
    encrypted             = true
    delete_on_termination = true
  }

  tags        = { Name = "qlac" }
  volume_tags = { Name = "qlac", project = "qlac" }

  lifecycle {
    # The database lives on this disk, so a newer Ubuntu image or setup script must not replace the server.
    ignore_changes = [ami, user_data]
  }
}

resource "aws_eip_association" "server" {
  allocation_id = aws_eip.server.id
  instance_id   = aws_instance.server.id
}

# The server's .env file is built from every parameter under /qlac/app. These are the plain settings;
# scripts/bootstrap.sh creates the secrets next to them, so no secret ever enters the OpenTofu state.
resource "aws_ssm_parameter" "app" {
  for_each = {
    APP_HOST       = local.app_host
    AUTH_HOST      = local.auth_host
    STORAGE_BUCKET = aws_s3_bucket.this["images"].id
    STORAGE_REGION = var.region
  }

  name  = "/qlac/app/${each.key}"
  type  = "String"
  value = each.value
}

data "aws_iam_policy_document" "assume_ec2" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "server" {
  name               = "qlac-server"
  assume_role_policy = data.aws_iam_policy_document.assume_ec2.json
}

resource "aws_iam_instance_profile" "server" {
  name = "qlac-server"
  role = aws_iam_role.server.name
}

resource "aws_iam_role_policy_attachment" "server_ssm" {
  role       = aws_iam_role.server.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "server" {
  statement {
    sid       = "ListOwnBuckets"
    actions   = ["s3:ListBucket"]
    resources = [for b in aws_s3_bucket.this : b.arn]
  }

  statement {
    sid       = "TemplateImages"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.this["images"].arn}/*"]
  }

  # DoesS3BucketExistV2 in S3ObjectStorage reads the bucket ACL.
  statement {
    sid       = "CheckImageBucket"
    actions   = ["s3:GetBucketAcl"]
    resources = [aws_s3_bucket.this["images"].arn]
  }

  statement {
    sid       = "ReadDeployBundlesAndBackups"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.this["ops"].arn}/*"]
  }

  statement {
    sid       = "WriteBackups"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.this["ops"].arn}/backups/*"]
  }

  statement {
    sid       = "ReadAppSettings"
    actions   = ["ssm:GetParametersByPath"]
    resources = ["arn:aws:ssm:${var.region}:${local.account_id}:parameter/qlac/app"]
  }

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid       = "PullImages"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [for r in aws_ecr_repository.this : r.arn]
  }
}

resource "aws_iam_role_policy" "server" {
  name   = "qlac-server"
  role   = aws_iam_role.server.id
  policy = data.aws_iam_policy_document.server.json
}
