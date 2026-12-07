data "aws_caller_identity" "current" {}

locals {
  model_profiles = jsondecode(file("${path.module}/model-profiles.json")).profiles
  profile        = local.model_profiles[var.model_profile]
  catalogue_seed = jsondecode(file("${path.module}/../contracts/catalogue.seed.json"))
  catalogue_items = {
    for item in local.catalogue_seed : item.id => item
  }
  inference_profile_arn = "arn:aws:bedrock:${var.region}:${data.aws_caller_identity.current.account_id}:inference-profile/${local.profile.model_id}"
}
