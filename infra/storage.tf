# force_destroy / force_delete let `scripts/destroy.sh` remove these even when they still hold data.

locals {
  account_id = data.aws_caller_identity.current.account_id
  buckets = {
    images = "qlac-images-${local.account_id}-${var.region}" # certificate template images
    ops    = "qlac-ops-${local.account_id}-${var.region}"    # deploy bundles and database backups
  }
}

resource "aws_s3_bucket" "this" {
  for_each = local.buckets

  bucket        = each.value
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "this" {
  for_each = local.buckets

  bucket                  = aws_s3_bucket.this[each.key].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "ops" {
  bucket = aws_s3_bucket.this["ops"].id

  rule {
    id     = "expire-after-14-days"
    status = "Enabled"
    filter {}

    expiration {
      days = 14
    }
  }
}

resource "aws_ecr_repository" "this" {
  for_each = toset(["server", "keycloak"])

  name         = "qlac/${each.key}"
  force_delete = true
}

resource "aws_ecr_lifecycle_policy" "this" {
  for_each = aws_ecr_repository.this

  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 5 images"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 5 }
      action       = { type = "expire" }
    }]
  })
}
