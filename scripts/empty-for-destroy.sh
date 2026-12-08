#!/usr/bin/env bash
# empty-for-destroy.sh
# Empties the site bucket and the ECR repositories so terraform destroy can
# delete them. A build pushes the image and an attestation, and the tagged
# image can be a manifest list that still points at the others. Deleting one
# digest at a time reports success while leaving those images in place.
set -euo pipefail
cd "$(dirname "$0")/.."

state_attr() {
  terraform -chdir=infra state show -no-color "$1" 2>/dev/null \
    | sed -n "s/^ *${2} *= *\"\\([^\"]*\\)\"/\\1/p" \
    | head -n 1
}

region="$(state_attr aws_ecr_repository.chat region || true)"
if [ -z "$region" ]; then
  region="$(state_attr aws_ecr_repository.catalogue region || true)"
fi
if [ -z "$region" ]; then
  region="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
fi
if [ -z "$region" ]; then
  echo "Could not determine the AWS Region." >&2
  exit 1
fi
export AWS_REGION="$region" AWS_DEFAULT_REGION="$region"

bucket="$(state_attr aws_s3_bucket.frontend bucket || true)"
if [ -z "$bucket" ]; then
  bucket="$(state_attr aws_s3_bucket.frontend id || true)"
fi
if [ -n "$bucket" ]; then
  echo "==> Emptying s3://${bucket}"
  aws s3 rm "s3://${bucket}" --recursive --region "$region"
fi

repos="$(terraform -chdir=infra state list | grep '^aws_ecr_repository\.' || true)"
for addr in $repos; do
  name="$(state_attr "$addr" name)"
  if [ -z "$name" ]; then
    echo "Could not read the repository name of ${addr}." >&2
    exit 1
  fi
  echo "==> Emptying ECR ${name}"
  pass=1
  while [ "$pass" -le 3 ]; do
    digests="$(aws ecr list-images --region "$region" --repository-name "$name" --filter tagStatus=ANY --query 'imageIds[].imageDigest' --output text)"
    if [ -z "$digests" ] || [ "$digests" = "None" ]; then
      break
    fi
    ids=""
    count=0
    for digest in $digests; do
      ids="${ids} imageDigest=${digest}"
      count=$((count + 1))
      if [ "$count" -eq 100 ]; then
        # shellcheck disable=SC2086
        failures="$(aws ecr batch-delete-image --region "$region" --repository-name "$name" --image-ids $ids --query 'length(failures)' --output text)"
        if [ "$failures" != "0" ]; then
          echo "ECR refused to delete images in ${name}." >&2
          exit 1
        fi
        ids=""
        count=0
      fi
    done
    if [ -n "$ids" ]; then
      # shellcheck disable=SC2086
      failures="$(aws ecr batch-delete-image --region "$region" --repository-name "$name" --image-ids $ids --query 'length(failures)' --output text)"
      if [ "$failures" != "0" ]; then
        echo "ECR refused to delete images in ${name}." >&2
        exit 1
      fi
    fi
    pass=$((pass + 1))
  done
  left="$(aws ecr list-images --region "$region" --repository-name "$name" --filter tagStatus=ANY --query 'length(imageIds)' --output text)"
  if [ "$left" != "0" ]; then
    echo "ECR repository ${name} still has images." >&2
    exit 1
  fi
done
