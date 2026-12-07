#!/usr/bin/env bash
# deploy.sh
# Builds one service image for linux/arm64, pushes it to ECR, and starts
# or updates the ECS service. Usage: scripts/deploy.sh catalogue-api
set -euo pipefail
cd "$(dirname "$0")/.."

service="${1:-}"
case "$service" in
  catalogue-api|chat-service) ;;
  *)
    echo "Usage: scripts/deploy.sh catalogue-api|chat-service"
    exit 1
    ;;
esac

if [ ! -f "apps/$service/Dockerfile" ]; then
  echo "No Dockerfile in apps/$service."
  exit 1
fi

echo "==> Reading Terraform outputs"
region="$(terraform -chdir=infra output -raw region)"
cluster="$(terraform -chdir=infra output -raw cluster_name)"
site="$(terraform -chdir=infra output -raw site_url)"
export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

if [ "$service" = "catalogue-api" ]; then
  repo="$(terraform -chdir=infra output -raw catalogue_api_repository_url)"
  ecs_service="$(terraform -chdir=infra output -raw catalogue_api_service)"
else
  repo="$(terraform -chdir=infra output -raw chat_service_repository_url)"
  ecs_service="$(terraform -chdir=infra output -raw chat_service_service)"
fi

registry="${repo%%/*}"
image_tag="local"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git rev-parse --verify HEAD >/dev/null 2>&1; then
  image_tag="$(git rev-parse --short HEAD)"
fi

echo "==> Logging in to ECR"
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry"

echo "==> Building the image"
docker build --platform linux/arm64 -t "$repo:$image_tag" -t "$repo:latest" "apps/$service"

echo "==> Pushing the image"
docker push "$repo:$image_tag"
docker push "$repo:latest"

echo "==> Updating the service"
task_def="$(aws ecs describe-services --region "$region" --cluster "$cluster" --services "$ecs_service" --query 'services[0].taskDefinition' --output text)"
family="$(basename "$task_def")"
family="${family%%:*}"
desired="$(aws ecs describe-services --region "$region" --cluster "$cluster" --services "$ecs_service" --query 'services[0].desiredCount' --output text)"

update_args=(
  --region "$region"
  --cluster "$cluster"
  --service "$ecs_service"
  --task-definition "$family"
)
if [ "$desired" = "0" ]; then
  update_args+=(--desired-count 1)
else
  update_args+=(--force-new-deployment)
fi
aws ecs update-service "${update_args[@]}" >/dev/null

echo "==> Waiting for the service to be stable"
aws ecs wait services-stable --region "$region" --cluster "$cluster" --services "$ecs_service"

echo "==> Done"
echo "Site: $site"
if [ "$service" = "catalogue-api" ]; then
  echo "Check: curl -s $site/api/catalogue"
else
  echo "Check: open $site and ask the assistant"
fi
