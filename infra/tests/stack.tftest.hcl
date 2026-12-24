# Runs without an AWS account: every AWS call is mocked. Run with `tofu -chdir=infra test`.
mock_provider "aws" {
  mock_resource "aws_eip" {
    defaults = { public_ip = "203.0.113.7" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }
  mock_resource "aws_ce_anomaly_monitor" {
    defaults = { arn = "arn:aws:ce::123456789012:anomalymonitor/mock" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{}" }
  }
}

variables {
  region      = "ap-southeast-1"
  alert_email = "alerts@example.com"
}

run "without_a_domain" {
  assert {
    condition     = output.app_url == "https://app.203-0-113-7.sslip.io"
    error_message = "Without a domain the address must come from the server's IP."
  }
  assert {
    condition     = length(aws_route53_record.public) == 0
    error_message = "No DNS records without a domain."
  }
  assert {
    condition     = one(aws_instance.server.credit_specification).cpu_credits == "standard"
    error_message = "Unlimited CPU credits can add charges."
  }
  assert {
    condition     = one(aws_budgets_budget_action.stop_server.action_threshold).action_threshold_value == 75
    error_message = "The server must stop at 75 USD by default."
  }
  assert {
    condition     = alltrue([for b in aws_s3_bucket.this : b.force_destroy]) && alltrue([for r in aws_ecr_repository.this : r.force_delete])
    error_message = "destroy.sh must be able to delete storage that still holds data."
  }
}

run "with_a_route53_domain_and_existing_monitor" {
  variables {
    domain              = "demo.example.com"
    route53_zone_id     = "Z123"
    anomaly_monitor_arn = "arn:aws:ce::123456789012:anomalymonitor/existing"
  }
  assert {
    condition     = output.app_url == "https://app.demo.example.com" && length(aws_route53_record.public) == 2
    error_message = "A Route 53 domain must be used and get both records."
  }
  assert {
    condition     = length(aws_ce_anomaly_monitor.services) == 0
    error_message = "An existing monitor must be reused: AWS allows only one."
  }
}

run "stop_must_come_after_the_warnings" {
  command = plan
  variables {
    stop_at_usd = 40
  }
  expect_failures = [var.stop_at_usd]
}
