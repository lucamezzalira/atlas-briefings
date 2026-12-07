#!/usr/bin/env bash
# deploy-frontend.sh
# Uploads apps/frontend to the private bucket and refreshes CloudFront.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Reading Terraform outputs"
region="$(terraform -chdir=infra output -raw region)"
bucket="$(terraform -chdir=infra output -raw frontend_bucket)"
distribution="$(terraform -chdir=infra output -raw distribution_id)"
site="$(terraform -chdir=infra output -raw site_url)"
export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

echo "==> Uploading the site"
aws s3 sync apps/frontend "s3://$bucket" --delete --region "$region"

echo "==> Refreshing CloudFront"
aws cloudfront create-invalidation --distribution-id "$distribution" --paths "/*" >/dev/null

echo "==> Done"
echo "Site: $site"
