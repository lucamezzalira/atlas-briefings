data "aws_caller_identity" "current" {}

locals {
  model_profiles = jsondecode(file("${path.module}/model-profiles.json")).profiles
  profile        = local.model_profiles[var.model_profile]
  catalogue_seed = jsondecode(file("${path.module}/../contracts/catalogue.seed.json"))
  catalogue_items = {
    for item in local.catalogue_seed : item.id => item
  }
  inference_profile_arn = "arn:aws:bedrock:${var.region}:${data.aws_caller_identity.current.account_id}:inference-profile/${local.profile.model_id}"
  # Regional hostname on the interface endpoint (no AZ suffix). The generic
  # dynamodb.<region>.vpce.amazonaws.com name does not resolve when private DNS is off.
  dynamodb_vpce_dns_name = [
    for entry in aws_vpc_endpoint.interface["dynamodb"].dns_entry :
    entry.dns_name
    if length(regexall("-${var.region}[a-z]\\.", entry.dns_name)) == 0
  ][0]
}
