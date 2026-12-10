# 0005. One VPC per fellow on a shared AWS account

## Status
Accepted, 10 December 2026.

## Context
The workshop used to assume one AWS account per fellow. Fellows now share a single account in eu-west-1, with a VPC quota of one per fellow. Every fellow runs Terraform from their own laptop with local state. Collisions come from identical resource names (default `name_prefix = atlas`), from Bedrock invocation logging (one configuration per account and Region), and from regional quotas (gateway VPC endpoints capped at 20).

## Decision
- Each fellow gets a unique `name_prefix` (for example `atlas-f01`) via `make configure`, written to gitignored `infra/terraform.tfvars`. Validation rejects `atlas` and malformed names. Resources are tagged `Fellow = name_prefix`. The VPC carries `Name = name_prefix`.
- Do not add a remote Terraform backend. `make destroy` only removes resources in that laptop's state.
- Remove Bedrock invocation logging from the fellow module. The facilitator runs `make enable-bedrock-logging` once. Step 5 reads log group `/bedrock/atlas/invocations`.
- Keep catalogue and chat as two ECS services (account Fargate quota is sufficient).
- DynamoDB uses an interface VPC endpoint. Only the S3 gateway endpoint remains, so 18 fellows fit the gateway-endpoint quota of 20.
- Account service-linked roles for ECS, Elastic Load Balancing, and CloudFront VPC origins are created with `make service-roles` before fellows apply. Fellow Terraform only references them with `data` sources.
- Region stays `eu-west-1`. VPC CIDR stays `10.40.0.0/16` on separate VPCs (no peering).

## Consequences
- A fellow who deletes local state cannot apply again with the same prefix if their VPC still exists, and the quota has no spare VPC.
- Bedrock metrics on the shared dashboard move when anyone in the account calls the model. Invocation logs are shared; filter on `identity.arn` containing `${name_prefix}-chat-task`.
- Container images pull Node from public ECR to avoid Docker Hub rate limits on a shared venue network.

## Anti-pattern
- `aws_iam_service_linked_role` or per-fellow `aws_bedrock_model_invocation_logging_configuration` in the fellow module.
- A second gateway VPC endpoint per fellow (DynamoDB gateway) when the regional cap is 20.
- Merging catalogue and chat into one task unless Fargate quota forces it.

## Metadata
- Related ADRs: 0001, 0003
- Code: `infra/variables.tf`, `infra/network.tf`, `scripts/prefix-check.sh`, `scripts/configure.sh`