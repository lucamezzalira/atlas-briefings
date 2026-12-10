#!/usr/bin/env bash
# preflight.sh
# Read-only checks before the first deploy: tools, AWS login, Region, fellow id,
# and a real Bedrock call (normal and streaming) for the active model profile.
# It changes nothing in your account. Run it with: make preflight
set -uo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=tfvar.sh
source scripts/tfvar.sh
tfvars="$(pwd)/infra/terraform.tfvars"

fail=0
pass() { echo "PASS  $1"; }
warn() { echo "WARN  $1"; }
bad()  { echo "FAIL  $1"; fail=1; }

# AWS identity and Region
if ident=$(aws sts get-caller-identity --output text --query '[Account,Arn]' 2>&1); then
  # Mask the 12-digit account id so the output is safe to paste or screen-share.
  masked=$(printf '%s' "$ident" | sed -E 's/[0-9]{8}([0-9]{4})/********\1/g')
  pass "AWS login: $masked"
  case "$ident" in *:root) warn "you are using the root user. Use an IAM user or an SSO role.";; esac
else
  bad "not logged in to AWS. Run: aws login   ($ident)"
fi
region="${AWS_REGION:-${AWS_DEFAULT_REGION:-$(aws configure get region 2>/dev/null || true)}}"
if [ "${region:-}" = "eu-west-1" ]; then pass "Region is eu-west-1"; else warn "Region is '${region:-unset}'. This workshop uses eu-west-1. The scripts set it for you."; fi
export AWS_REGION=eu-west-1

# Tools
command -v git >/dev/null && pass "git" || bad "git is not installed. See SETUP.md"
command -v terraform >/dev/null && pass "terraform $(terraform version 2>/dev/null | head -1)" || bad "terraform is not installed. See SETUP.md"
if command -v node >/dev/null; then
  major=$(node -p 'process.versions.node.split(".")[0]')
  if [ "$major" -ge 26 ]; then pass "node $(node -v)"
  elif [ "$major" -ge 22 ]; then warn "node $(node -v) works for the tests, but the workshop uses the latest LTS (26). See SETUP.md"
  else bad "node $(node -v) is too old. Install the latest LTS, see SETUP.md"; fi
else bad "node is not installed. See SETUP.md"; fi
if docker info >/dev/null 2>&1; then
  pass "Docker is running"
  if docker buildx ls 2>/dev/null | grep -q arm64 || [ "$(uname -m)" = "arm64" ] || [ "$(uname -m)" = "aarch64" ]; then
    pass "Docker can build linux/arm64"
  else
    warn "could not confirm linux/arm64 builds. If a build fails, run: docker run --privileged --rm tonistiigi/binfmt --install arm64"
  fi
else bad "Docker is not running"; fi
command -v tflint >/dev/null && pass "tflint" || warn "tflint is not installed (needed in step 3). See SETUP.md"
{ command -v checkov >/dev/null || command -v uvx >/dev/null; } && pass "checkov or uvx" || warn "neither checkov nor uvx is installed (needed in step 3). See SETUP.md"

# Fellow id (shared account)
echo
echo "Fellow id:"
if scripts/prefix-check.sh; then
  :
else
  fail=1
fi

# Active model profile
echo
active="${MODEL_PROFILE:-$(tfvar_value model_profile "$tfvars")}"
active="${active:-sonnet-5-5}"
echo "Active model profile: $active (normal and streaming call):"
if node scripts/preflight-stream.mjs "$active"; then
  pass "model profile $active works"
else
  bad "model profile $active does not work. Run make configure and pick another profile, or ask your facilitator."
fi
exit $fail
