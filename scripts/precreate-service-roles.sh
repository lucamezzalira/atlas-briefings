#!/usr/bin/env bash
# precreate-service-roles.sh
# Facilitator-only. Creates account service-linked roles before fellows apply.
set -euo pipefail
cd "$(dirname "$0")/.."

region="${AWS_REGION:-eu-west-1}"
export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

create_slr() {
  local svc="$1"
  echo "==> $svc"
  if out=$(aws iam create-service-linked-role --aws-service-name "$svc" 2>&1); then
    echo "$out"
  elif printf '%s' "$out" | grep -qiE 'has been taken|already exists'; then
    echo "already exists"
  else
    echo "$out" >&2
    exit 1
  fi
}

create_slr ecs.amazonaws.com
create_slr elasticloadbalancing.amazonaws.com
create_slr vpc-origin.cloudfront.amazonaws.com

echo "Done. Service-linked roles are ready for fellow applies."