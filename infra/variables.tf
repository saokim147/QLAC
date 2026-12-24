# scripts/tofu.sh fills these from the settings that scripts/bootstrap.sh saved in Parameter Store.

variable "region" {
  type        = string
  description = "AWS region for everything except the global billing resources."
}

variable "alert_email" {
  type        = string
  sensitive   = true
  description = "Receives the cost alerts. Kept out of Git and of the public workflow logs."
}

variable "domain" {
  type        = string
  default     = ""
  description = "Domain for app.<domain> and auth.<domain>. Empty uses free sslip.io names built from the server's IP."
}

variable "route53_zone_id" {
  type        = string
  default     = ""
  description = "Hosted zone of the domain. Empty means you add the two DNS records yourself."
}

variable "anomaly_monitor_arn" {
  type        = string
  default     = ""
  description = "Existing AWS-services anomaly monitor to use. AWS allows one per account and gives new accounts one."
}

variable "instance_type" {
  type        = string
  default     = "t4g.medium"
  description = "Must be an ARM (Graviton) type: the images are built for arm64."
}

variable "monthly_budget_usd" {
  type        = number
  default     = 50
  description = "Emails are sent at 90% and 100% of this, and when the forecast passes it."
}

variable "daily_budget_usd" {
  type        = number
  default     = 3
  description = "A normal day costs about 1.40 USD, so this catches a spike early."
}

variable "stop_at_usd" {
  type        = number
  default     = 75
  description = "Month-to-date spend at which AWS stops the server. The site goes offline; the data stays."

  validation {
    condition     = var.stop_at_usd > var.monthly_budget_usd
    error_message = "stop_at_usd must be above monthly_budget_usd, or the site stops before the last warning."
  }
}
