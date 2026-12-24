terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # The bucket and region are passed by scripts/tofu.sh, which also turns on state encryption.
  backend "s3" {
    key          = "qlac.tfstate"
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region

  # scripts/destroy.sh looks for this tag to check that nothing was left behind.
  default_tags {
    tags = { project = "qlac" }
  }
}

data "aws_caller_identity" "current" {}
