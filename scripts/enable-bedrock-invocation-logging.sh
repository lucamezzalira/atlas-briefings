#!/usr/bin/env bash
# enable-bedrock-invocation-logging.sh
# Facilitator-only. One Bedrock invocation logging configuration per account and Region.
set -euo pipefail
cd "$(dirname "$0")/.."

region="${AWS_REGION:-eu-west-1}"
export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

log_group="/bedrock/atlas/invocations"
role_name="atlas-bedrock-invocation-logging"

account="$(aws sts get-caller-identity --query Account --output text)"

echo "==> Log group $log_group"
aws logs create-log-group --log-group-name "$log_group" --region "$region" 2>/dev/null || true

trust_doc="$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "bedrock.amazonaws.com" },
    "Action": "sts:AssumeRole",
    "Condition": {
      "StringEquals": { "aws:SourceAccount": "$account" },
      "ArnLike": { "aws:SourceArn": "arn:aws:bedrock:${region}:${account}:*" }
    }
  }]
}
EOF
)"

echo "==> IAM role $role_name"
if ! aws iam get-role --role-name "$role_name" >/dev/null 2>&1; then
  aws iam create-role --role-name "$role_name" --assume-role-policy-document "$trust_doc" >/dev/null
fi

log_arn="$(aws logs describe-log-groups --log-group-name-prefix "$log_group" --region "$region" --query 'logGroups[0].arn' --output text)"
# DescribeLogGroups returns the group ARN with a trailing :* . Bedrock checks the stream ARN without it.
log_arn="${log_arn%:\*}"
policy_doc="$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
    "Resource": "${log_arn}:log-stream:aws/bedrock/modelinvocations"
  }]
}
EOF
)"
aws iam put-role-policy --role-name "$role_name" --policy-name bedrock-logging --policy-document "$policy_doc" >/dev/null

role_arn="$(aws iam get-role --role-name "$role_name" --query Role.Arn --output text)"

echo "==> Bedrock invocation logging configuration"
logging_config="{
  \"textDataDeliveryEnabled\": true,
  \"embeddingDataDeliveryEnabled\": false,
  \"imageDataDeliveryEnabled\": false,
  \"cloudWatchConfig\": {
    \"logGroupName\": \"$log_group\",
    \"roleArn\": \"$role_arn\"
  }
}"
ok=0
for attempt in 1 2 3 4 5 6; do
  if aws bedrock put-model-invocation-logging-configuration --region "$region" --logging-config "$logging_config" >/dev/null; then
    ok=1
    break
  fi
  echo "Bedrock has not accepted the logging role yet (attempt ${attempt}). Waiting."
  sleep 5
done
if [ "$ok" != 1 ]; then
  exit 1
fi

echo "Done. Fellows use log group $log_group in step 5."