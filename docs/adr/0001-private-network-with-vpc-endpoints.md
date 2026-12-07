# 0001. Tasks live in private subnets and reach AWS through VPC endpoints

## Status
Accepted, 6 December 2026.

## Context
Atlas Briefings runs two Fargate services that call DynamoDB, Amazon Bedrock, ECR and CloudWatch Logs. The workshop promise to the fellows is that Bedrock is reachable only from inside the account's network, and that the load balancer and the tasks have no public address. Eighteen beginners deploy this from their own laptops, so the network must be simple enough to explain in five minutes and cheap enough to leave running for a day.

We considered 3 other options:
- Public subnets with public IPs on the tasks. Simplest to build, but it contradicts the promise above and teaches the wrong default.
- Private subnets with a NAT gateway. Tasks could reach every public AWS endpoint without extra setup, but it adds an hourly and a per-GB charge per gateway and gives the tasks a route to the whole internet. We do not need that route, so we would be paying for a path we then have to defend.
- Private subnets with endpoints only for Bedrock. ECR image pulls and log delivery would still need a public path, so the tasks could not start.

## Decision
The VPC has two private subnets in two Availability Zones, no public subnets that hold workloads, and no NAT gateway. Every AWS service the tasks call is reached through a VPC endpoint: interface endpoints for ECR (api and dkr), CloudWatch Logs and Bedrock Runtime, with private DNS enabled, and gateway endpoints for S3 and DynamoDB. The endpoint security group allows port 443 from the VPC CIDR only.

A task that needs a new AWS service gets a new endpoint in the same Terraform file. It does not get a NAT gateway and it does not get a public IP.

## Consequences
- Bedrock traffic never leaves the AWS network, and the tasks cannot reach arbitrary internet hosts. A dependency that downloads something at runtime will fail.
- Each interface endpoint has an hourly charge per Availability Zone. For a one-day workshop this is small, but it is not zero, and `make destroy` at the end of the day matters.
- A missing endpoint or a missing permission looks the same from the application: a timeout or an AccessDenied. Debugging starts in CloudWatch Logs, which is why logs are wired from the first apply.
- Container images come only from the account's own ECR. A task that tries to pull an image from a public registry cannot start, because there is no route to it.
- We did not compare the endpoint cost against a NAT gateway for a long-running workload. For production the answer may differ.

## Pattern
Adding access to a new AWS service (in `infra/network.tf`):
```hcl
resource "aws_vpc_endpoint" "bedrock_runtime" {
  vpc_id              = aws_vpc.main.id
  service_name        = "com.amazonaws.${var.region}.bedrock-runtime"
  vpc_endpoint_type   = "Interface"
  subnet_ids          = aws_subnet.private[*].id
  security_group_ids  = [aws_security_group.endpoints.id]
  private_dns_enabled = true
}
```

## Anti-pattern
```hcl
resource "aws_nat_gateway" "main" {   # rejected: adds a public route and a recurring cost
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public[0].id
}
```
```hcl
network_configuration {
  assign_public_ip = true             # rejected: tasks must stay private
}
```

## AI usage notes
- When a task in a private subnet times out calling an AWS service, check for the missing VPC endpoint first, then the IAM policy.
- If you think the design needs a NAT gateway, a public subnet or a public IP on a task, stop and propose a new ADR. Do not add one.
- Never add `assign_public_ip = true` to an ECS service.

## Metadata
- Related ADRs: 0002
- Related docs: `spec/prd/PRD-02-platform.md`, requirements 4 to 6
- Code: `infra/network.tf`, `infra/ecs.tf`
