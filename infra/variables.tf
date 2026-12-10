variable "region" {
  type        = string
  default     = "eu-west-1"
  description = "AWS Region for every resource."

  validation {
    condition     = var.region == "eu-west-1"
    error_message = "This workshop runs only in eu-west-1."
  }
}

variable "name_prefix" {
  type        = string
  description = "Unique fellow id for resource names. Set with make configure."

  validation {
    condition = (
      length(var.name_prefix) >= 1 &&
      length(var.name_prefix) <= 18 &&
      var.name_prefix != "atlas" &&
      !strcontains(var.name_prefix, "--") &&
      can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?$", var.name_prefix))
    )
    error_message = "name_prefix must be 1-18 lowercase letters, digits, or hyphens, cannot start or end with a hyphen, cannot contain --, and cannot be atlas."
  }
}

variable "model_profile" {
  type        = string
  default     = "sonnet-5-5"
  description = "Active key in infra/model-profiles.json."

  validation {
    condition     = contains(keys(jsondecode(file("${path.module}/model-profiles.json")).profiles), var.model_profile)
    error_message = "model_profile must be a key in infra/model-profiles.json."
  }
}

variable "release_channel" {
  type        = string
  default     = "stable"
  description = "Release channel."
}