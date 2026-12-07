# 0003. Terraform owns the infrastructure and the deploy script owns the container image

## Status
Accepted, 6 December 2026.

## Context
An ECS service needs an image that exists in ECR before its tasks can start, but Terraform does not build or push images. The fellows run Terraform once at the start of the day, then change application code many times, and they are beginners who should not need to learn how Terraform and image tags interact.

We considered 3 other options:
- Terraform builds and pushes the image (a `local-exec` provisioner or a Docker provider). It hides the build inside `apply`, ties every code change to an infrastructure run, and fails in ways that are hard to read.
- Terraform creates the services pointing at a placeholder public image. It starts at once, but tasks in private subnets without a NAT cannot pull from a public registry (ADR 0001).
- Two Terraform stacks, one for the base and one for the services, applied in order. It is clean in a real team but doubles the commands and the state files a beginner has to understand.

## Decision
Terraform creates the cluster, the ECR repositories, the task definitions and both ECS services, and the services start with `desired_count = 0`. The task definitions point at `<repository url>:latest`. The Terraform resources ignore later changes to `desired_count` and `task_definition`.

The script `scripts/deploy.sh` owns everything after that: it builds the image for `linux/arm64`, pushes it with a short git SHA tag and `latest`, scales the service to 1 if it is at 0, otherwise forces a new deployment, and waits for the service to be stable. Application changes never run Terraform.

## Consequences
- A code change takes one command, `make deploy SERVICE=<name>`, and does not touch Terraform state.
- Before the first deploy the services have zero tasks. `make apply` alone does not give a working site, and the README and the first workshop step say so.
- The tag `latest` is mutable, so the repository cannot show which commit is running from the tag alone. The SHA tag is pushed as well, and the lifecycle rule keeps the last 5 images.
- A change that Terraform makes to a task definition, such as a different model profile, creates a new revision but does not reach the running service by itself. `deploy.sh` points the service at the latest revision of its family, so every deploy picks up the configuration as well as the image.
- The live task definition can differ from the Terraform one. This is intended, and `terraform plan` will not report it because of the ignore rule.
- Image tags stay mutable because the script pushes `latest`. A scanner will flag this, and we accept it for the demo.

## Pattern
The service resource (in `infra/ecs.tf`):
```hcl
resource "aws_ecs_service" "catalogue" {
  name          = "${var.name_prefix}-catalogue-api"
  desired_count = 0
  # ...
  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }
}
```
Shipping a change:
```
make deploy SERVICE=catalogue-api
```

## Anti-pattern
```hcl
resource "null_resource" "build" {          # rejected: no builds inside Terraform
  provisioner "local-exec" {
    command = "docker build -t ${aws_ecr_repository.app.repository_url} . && docker push ..."
  }
}
```
Running `terraform apply` to ship application code is also rejected.

## AI usage notes
- To ship application code, run `make deploy SERVICE=<name>`. Never edit Terraform for that.
- Never remove the `ignore_changes` block from a service. Without it, the next `terraform apply` scales the services back to zero.
- If a task cannot start, check that an image exists in ECR before you change any infrastructure.

## Metadata
- Related ADRs: 0001
- Related docs: `spec/prd/PRD-02-platform.md`, requirements 12 and 13; `spec/prd/PRD-03-services-and-tooling.md`, sections D and E
- Code: `infra/ecs.tf`, `scripts/deploy.sh`, `Makefile`
