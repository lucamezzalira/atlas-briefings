output "site_url" {
  description = "HTTPS address of the site."
  value       = "https://${aws_cloudfront_distribution.site.domain_name}"
}

output "region" {
  description = "AWS Region."
  value       = var.region
}

output "account_id" {
  description = "AWS account id."
  value       = data.aws_caller_identity.current.account_id
}

output "cluster_name" {
  description = "ECS cluster name."
  value       = aws_ecs_cluster.main.name
}

output "catalogue_api_service" {
  description = "ECS service name for the catalogue API."
  value       = aws_ecs_service.catalogue.name
}

output "chat_service_service" {
  description = "ECS service name for the chat service."
  value       = aws_ecs_service.chat.name
}

output "catalogue_api_repository_url" {
  description = "ECR repository URL for the catalogue API."
  value       = aws_ecr_repository.catalogue.repository_url
}

output "chat_service_repository_url" {
  description = "ECR repository URL for the chat service."
  value       = aws_ecr_repository.chat.repository_url
}

output "table_name" {
  description = "DynamoDB table that holds the catalogue."
  value       = aws_dynamodb_table.catalogue.name
}

output "frontend_bucket" {
  description = "Private S3 bucket for the static site."
  value       = aws_s3_bucket.frontend.id
}

output "distribution_id" {
  description = "CloudFront distribution id."
  value       = aws_cloudfront_distribution.site.id
}

output "dashboard_url" {
  description = "CloudWatch dashboard for this stack."
  value       = "https://${var.region}.console.aws.amazon.com/cloudwatch/home?region=${var.region}#dashboards:name=${aws_cloudwatch_dashboard.overview.dashboard_name}"
}

output "log_group_catalogue" {
  description = "Log group for the catalogue API."
  value       = aws_cloudwatch_log_group.catalogue.name
}

output "log_group_chat" {
  description = "Log group for the chat service."
  value       = aws_cloudwatch_log_group.chat.name
}

output "model_profile" {
  description = "Active model profile key."
  value       = var.model_profile
}

output "bedrock_model_id" {
  description = "Model id of the active profile."
  value       = local.profile.model_id
}

output "bedrock_invocation_log_group" {
  description = "Shared Bedrock invocation log group for the account (facilitator-owned)."
  value       = "/bedrock/atlas/invocations"
}

output "name_prefix" {
  description = "Fellow resource prefix for this stack."
  value       = var.name_prefix
}

output "service_linked_roles" {
  description = "Account service-linked roles required before apply (facilitator: make service-roles)."
  value = {
    ecs                  = data.aws_iam_role.ecs.arn
    elasticloadbalancing = data.aws_iam_role.elasticloadbalancing.arn
    cloudfront_vpc_origin = data.aws_iam_role.cloudfront_vpc_origin.arn
  }
}
