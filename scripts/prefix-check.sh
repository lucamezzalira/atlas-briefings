#!/usr/bin/env bash
# prefix-check.sh
# Verifies infra/terraform.tfvars has a valid fellow name_prefix and that the
# prefix is not already used in the account by another stack.
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=tfvar.sh
source scripts/tfvar.sh

tfvars="$(pwd)/infra/terraform.tfvars"
region="${AWS_REGION:-eu-west-1}"
export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

fail() { echo "FAIL  $1" >&2; exit 1; }

if [ ! -f "$tfvars" ]; then
  fail "missing $tfvars. Run: make configure"
fi

prefix="$(tfvar_value name_prefix "$tfvars")"
if [ -z "$prefix" ]; then
  fail "name_prefix is not set in $tfvars. Run: make configure"
fi

if [ "$prefix" = "atlas" ]; then
  fail 'name_prefix cannot be "atlas" on a shared account. Run: make configure'
fi

if [ "${#prefix}" -gt 18 ]; then
  fail "name_prefix is longer than 18 characters"
fi

if ! printf '%s' "$prefix" | grep -Eq '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'; then
  fail "name_prefix must be lowercase letters, digits, and hyphens, and cannot start or end with a hyphen"
fi

if printf '%s' "$prefix" | grep -q -- '--'; then
  fail "name_prefix cannot contain --"
fi

tf_region="$(tfvar_value region "$tfvars")"
if [ -n "$tf_region" ] && [ "$tf_region" != "eu-west-1" ]; then
  fail "region in $tfvars must be eu-west-1"
fi

in_state() {
  # Do not pipe `terraform state list` into `grep -q`. grep exits at the first
  # match, terraform gets SIGPIPE, and pipefail then reports the resource as
  # missing even when it is in the state file.
  local listed
  listed="$(terraform -chdir=infra state list 2>/dev/null || true)"
  [[ "
${listed}
" == *"
$1
"* ]]
}

prefix_taken() {
  local msg="$1"
  echo "FAIL  $msg" >&2
  echo "      Pick another fellow id with make configure, or ask the facilitator if this is your stack but the state file is missing." >&2
  exit 1
}

if aws iam get-role --role-name "${prefix}-ecs-execution" >/dev/null 2>&1; then
  if ! in_state "aws_iam_role.execution"; then
    prefix_taken "IAM role ${prefix}-ecs-execution already exists and is not in this state file"
  fi
fi

if aws elbv2 describe-load-balancers --names "${prefix}-alb" --region "$region" >/dev/null 2>&1; then
  if ! in_state "aws_lb.app"; then
    prefix_taken "load balancer ${prefix}-alb already exists and is not in this state file"
  fi
fi

cluster_status="$(aws ecs describe-clusters --region "$region" --clusters "${prefix}-cluster" --query 'clusters[0].status' --output text 2>/dev/null || true)"
if [ "$cluster_status" = "ACTIVE" ]; then
  if ! in_state "aws_ecs_cluster.main"; then
    prefix_taken "ECS cluster ${prefix}-cluster already exists and is not in this state file"
  fi
fi

if aws ecr describe-repositories --region "$region" --repository-names "${prefix}-catalogue-api" >/dev/null 2>&1; then
  if ! in_state "aws_ecr_repository.catalogue"; then
    prefix_taken "ECR repository ${prefix}-catalogue-api already exists and is not in this state file"
  fi
fi

vpc_ids="$(aws ec2 describe-vpcs --region "$region" --filters "Name=tag:Name,Values=${prefix}" --query 'Vpcs[].VpcId' --output text 2>/dev/null || true)"
for vpc in $vpc_ids; do
  [ -z "$vpc" ] && continue
  if ! in_state "aws_vpc.main"; then
    prefix_taken "VPC $vpc is tagged Name=${prefix} and is not in this state file"
  fi
done

for role in AWSServiceRoleForECS AWSServiceRoleForElasticLoadBalancing AWSServiceRoleForCloudFrontVPCOrigin; do
  if ! aws iam get-role --role-name "$role" >/dev/null 2>&1; then
    fail "missing service-linked role $role. Ask the facilitator to run: make service-roles"
  fi
done

echo "PASS  name_prefix=${prefix}"