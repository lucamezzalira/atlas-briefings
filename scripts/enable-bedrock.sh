#!/usr/bin/env bash
# enable-bedrock.sh
# Sends one short Converse call so model access can turn on during the talk.
# A failure here does not fail the apply. The model may need up to 15 minutes.
set -euo pipefail
cd "$(dirname "$0")/.."

region="$(terraform -chdir=infra output -raw region 2>/dev/null || true)"
model_id="$(terraform -chdir=infra output -raw bedrock_model_id 2>/dev/null || true)"
if [ -z "$region" ] || [ -z "$model_id" ]; then
  echo "The model may take up to 15 minutes to become available."
  exit 0
fi

export AWS_REGION="$region"
export AWS_DEFAULT_REGION="$region"

if ! aws bedrock-runtime converse \
  --region "$region" \
  --model-id "$model_id" \
  --messages '[{"role":"user","content":[{"text":"ping"}]}]' \
  --inference-config '{"maxTokens":256}' \
  >/dev/null 2>&1; then
  echo "The model may take up to 15 minutes to become available."
fi

exit 0
