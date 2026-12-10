# Account-wide service-linked roles. The facilitator creates them with make service-roles.
data "aws_iam_role" "ecs" {
  name = "AWSServiceRoleForECS"
}

data "aws_iam_role" "elasticloadbalancing" {
  name = "AWSServiceRoleForElasticLoadBalancing"
}

data "aws_iam_role" "cloudfront_vpc_origin" {
  name = "AWSServiceRoleForCloudFrontVPCOrigin"
}