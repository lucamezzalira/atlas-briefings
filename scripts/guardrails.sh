#!/usr/bin/env bash
# Checks the AGENTS.md Security and Boundaries rules that grep and git can see.
# Skipped, because a script cannot see them: running terraform apply or destroy,
# and whether a person asked before an infra/ edit.
set -u

cd "$(git rev-parse --show-toplevel)" || exit 1

failed=0

report() {
  what="$1"
  rule="$2"
  instead="$3"
  matches="$4"
  if [ -z "$matches" ]; then
    return 0
  fi
  failed=1
  printf 'FAIL %s\n' "$what"
  printf 'AGENTS.md: %s\n' "$rule"
  printf 'Do instead: %s\n' "$instead"
  printf '%s\n' "$matches" | sed '/^$/d' | head -n 8
}

# grep -R over the given dirs. BSD grep: no \s, no \b. Empty result is success.
scan() {
  pattern="$1"
  shift
  hits=""
  for dir in "$@"; do
    if [ ! -d "$dir" ]; then
      continue
    fi
    found=$(grep -R -n -E \
      --include='*.js' \
      --include='*.tf' \
      --include='*.json' \
      --include='*.yml' \
      --include='*.yaml' \
      --include='*.sh' \
      --exclude-dir=node_modules \
      --exclude-dir=.git \
      --exclude-dir=.terraform \
      --exclude-dir=.verify \
      --exclude-dir=test \
      --exclude='guardrails.sh' \
      --exclude='package-lock.json' \
      -e "$pattern" \
      "$dir" 2>/dev/null || true)
    if [ -n "$found" ]; then
      if [ -n "$hits" ]; then
        hits=$(printf '%s\n%s' "$hits" "$found")
      else
        hits="$found"
      fi
    fi
  done
  printf '%s' "$hits"
}

# Credentials, tokens, account ids. Literals only, not process.env.
cred_pattern='AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|aws_secret_access_key[[:space:]]*=[[:space:]]*"[^"]+"|aws_access_key_id[[:space:]]*=[[:space:]]*"AKIA|arn:aws:[a-z0-9-]+:[a-z0-9-]*:[0-9]{12}:|account_id[[:space:]]*=[[:space:]]*"[0-9]{12}"'
report \
  "credential, token, or account id written into a file" \
  "Never put credentials, tokens or account ids in code, logs or commits." \
  "read them from the environment." \
  "$(scan "$cred_pattern" apps templates infra scripts)"

# Visitor text, secret tokens, or the full model output inside a log call.
log_pattern='(console\.(log|info|debug|warn|error)|log\.(info|debug|warn|error|fatal)|app\.log\.(info|debug|warn|error)|logger\.(info|debug|warn|error))\([^;]*[[:<:]](userText|visitorText|visitorMessage|promptText|modelOutput|fullOutput|completionText|assistantText|outputText|accessToken|idToken|refreshToken|sessionToken|authToken)[[:>:]]'
report \
  "log call includes visitor text, a token, or full model output" \
  "Never log visitor text, tokens or full model output." \
  "log ids, counts and durations." \
  "$(scan "$log_pattern" apps templates)"

# A stack trace placed on a response, not a fixed message.
stack_pattern='\.(send|code)\([^;]*\.stack[[:space:]]*\)|message:[[:space:]]*(err|error|e)\.stack|stack:[[:space:]]*(err|error|e)\.stack'
report \
  "stack trace sent to a client" \
  "Never send stack traces to a client." \
  "send a fixed message and log the real error." \
  "$(scan "$stack_pattern" apps templates)"

# Uncommitted edits under contracts/. The script cannot see whether someone asked.
contract_changes=$(git status --porcelain -- contracts || true)
report \
  "uncommitted change under contracts/" \
  "Never change a file in contracts/ unless the person asks in the same message." \
  "propose the change and stop." \
  "$contract_changes"

# Any edit of the boilerplate, committed or not, shows up as a diff against HEAD
# or as an untracked file. A clean tree passes.
boilerplate_changes=$(git status --porcelain -- templates/api-boilerplate || true)
report \
  "edit under templates/api-boilerplate/" \
  "Never edit templates/api-boilerplate/." \
  "copy it into apps/<service>/." \
  "$boilerplate_changes"

# NAT, a public subnet, a public IP, or a public load balancer.
public_pattern='resource[[:space:]]+"aws_nat_gateway"|resource[[:space:]]+"aws_eip"|map_public_ip_on_launch[[:space:]]*=[[:space:]]*true|associate_public_ip_address[[:space:]]*=[[:space:]]*true|internal[[:space:]]*=[[:space:]]*false'
report \
  "NAT gateway, public subnet, public IP, or public load balancer" \
  "Never add a NAT gateway, a public subnet, a public IP or a public load balancer." \
  "propose a VPC endpoint." \
  "$(scan "$public_pattern" infra)"

# Literal model id, effort, or token limit in service source. Env reads do not match.
model_pattern='modelId[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']+["'"'"']|model_id[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']+["'"'"']|maxTokens[[:space:]]*[:=][[:space:]]*[0-9]+|max_tokens[[:space:]]*[:=][[:space:]]*[0-9]+|effort[[:space:]]*[:=][[:space:]]*["'"'"'](low|medium|high|max|minimal|xhigh)["'"'"']'
model_dirs=""
for dir in apps/*/src templates; do
  if [ -d "$dir" ]; then
    if [ -n "$model_dirs" ]; then
      model_dirs="$model_dirs $dir"
    else
      model_dirs="$dir"
    fi
  fi
done
# shellcheck disable=SC2086
report \
  "hard-coded model id, effort, or token limit" \
  "Never hard-code a model id, an effort value or a token limit." \
  "read them from the environment." \
  "$(scan "$model_pattern" $model_dirs)"

# Image build or push inside Terraform. make deploy is the path that builds images.
image_pattern='docker[[:space:]]+build|docker[[:space:]]+push|resource[[:space:]]+"docker_image"|resource[[:space:]]+"docker_registry_image"'
report \
  "image build or push in Terraform" \
  "Never build or push images from Terraform." \
  "run make deploy." \
  "$(scan "$image_pattern" infra)"

# Frontend calling Bedrock or DynamoDB directly.
frontend_pattern='@aws-sdk/client-bedrock|@aws-sdk/client-dynamodb|@aws-sdk/lib-dynamodb|BedrockRuntimeClient|DynamoDBClient|DynamoDBDocumentClient|bedrock-runtime|dynamodb\.amazonaws\.com'
if [ -d apps/frontend ]; then
  report \
    "frontend calls Bedrock or DynamoDB" \
    "Never call Bedrock or DynamoDB from the frontend." \
    "call the services." \
    "$(scan "$frontend_pattern" apps/frontend)"
fi

if [ "$failed" -eq 0 ]; then
  printf 'guardrails: PASS\n'
  exit 0
fi
printf 'guardrails: FAIL\n'
exit 1
