variable "region" {
  type        = string
  default     = "eu-west-1"
  description = "AWS Region for every resource."
}

variable "name_prefix" {
  type        = string
  default     = "atlas"
  description = "Prefix for resource names."
}

variable "model_profile" {
  type        = string
  default     = "sonnet-4-6"
  description = "Active key in infra/model-profiles.json."

  validation {
    condition     = contains(keys(jsondecode(file("${path.module}/model-profiles.json")).profiles), var.model_profile)
    error_message = "model_profile must be a key in infra/model-profiles.json."
  }
}

variable "monthly_budget_usd" {
  type        = number
  default     = 30
  description = "Monthly cost budget in USD."
}

variable "alert_email" {
  type        = string
  default     = ""
  description = "Email for the budget alert. Leave empty to skip the email."
}

variable "release_channel" {
  type        = string
  default     = "stable"
  description = "Release channel."
}

variable "enable_bedrock_invocation_logging" {
  type        = bool
  default     = true
  description = "Write Bedrock invocation logs to CloudWatch. One configuration is allowed per account and Region."
}
