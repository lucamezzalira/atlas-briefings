#!/usr/bin/env bash
# configure.sh
# Interactive setup for infra/terraform.tfvars. Replaces the file only after all
# answers are valid. Ctrl-C before the final write leaves the old file.
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=tfvar.sh
source scripts/tfvar.sh

tfvars="infra/terraform.tfvars"
if [ "${1:-}" = "--if-needed" ] && [ -n "$(tfvar_value name_prefix "$tfvars")" ]; then
  exit 0
fi

if [ ! -t 0 ]; then
  echo "Run make configure from a terminal (needs /dev/tty)." >&2
  exit 1
fi
profiles="$(node -p 'Object.keys(JSON.parse(require("fs").readFileSync("infra/model-profiles.json","utf8")).profiles).join(" ")')"

read_tfvars() {
  local key="$1"
  local default="$2"
  local val=""
  if [ -f "$tfvars" ]; then
    val="$(tfvar_value "$key" "$tfvars")"
  fi
  if [ -n "$val" ]; then
    printf '%s' "$val"
    return
  fi
  printf '%s' "$default"
}

valid_prefix() {
  local p="$1"
  [ -n "$p" ] || return 1
  [ "$p" != "atlas" ] || return 1
  [ "${#p}" -le 18 ] || return 1
  printf '%s' "$p" | grep -q -- '--' && return 1
  printf '%s' "$p" | grep -Eq '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'
}

current_prefix="$(read_tfvars name_prefix "")"
current_profile="$(read_tfvars model_profile "sonnet-5-5")"

echo "Atlas Briefings workshop configuration"
echo
echo "name_prefix: your fellow id (max 18, lowercase, no leading/trailing hyphen, not \"atlas\")"
if [ -n "$current_prefix" ]; then
  echo "Current name_prefix: $current_prefix"
fi

while true; do
  if [ -n "$current_prefix" ]; then
    read -r -p "name_prefix [Enter keeps $current_prefix]: " answer </dev/tty
    answer="${answer:-$current_prefix}"
  else
    read -r -p "name_prefix: " answer </dev/tty
  fi
  if valid_prefix "$answer"; then
    prefix="$answer"
    break
  fi
  echo "Invalid prefix. Use 1-18 lowercase letters, digits, or hyphens. Cannot be atlas."
done

echo
echo "model_profile options: $profiles"
echo "Current model_profile: $current_profile"
while true; do
  read -r -p "model_profile [Enter keeps $current_profile]: " profile_answer </dev/tty
  profile_answer="${profile_answer:-$current_profile}"
  case " $profiles " in
    *" $profile_answer "*) model_profile="$profile_answer"; break ;;
    *) echo "Unknown profile. Choose one of: $profiles" ;;
  esac
done

state_prefix=""
if [ -f infra/terraform.tfstate ] && grep -q '"resources"' infra/terraform.tfstate 2>/dev/null; then
  state_prefix="$(terraform -chdir=infra output -raw name_prefix 2>/dev/null || true)"
  if [ -n "$state_prefix" ] && [ "$state_prefix" != "$prefix" ]; then
    echo
    echo "WARNING: terraform state already has name_prefix=$state_prefix."
    echo "Changing to $prefix will replace your VPC. The account allows one VPC per fellow."
    read -r -p "Write the new tfvars anyway? (yes/no): " confirm </dev/tty
    case "$confirm" in
      yes|YES) ;;
      *) echo "Kept $tfvars unchanged."; exit 0 ;;
    esac
  fi
fi

tmp="${tfvars}.tmp.$$"
cat >"$tmp" <<EOF
name_prefix = "${prefix}"
model_profile = "${model_profile}"
region        = "eu-west-1"
EOF
mv "$tmp" "$tfvars"
echo
echo "Wrote $tfvars"
if [ "${1:-}" != "--if-needed" ]; then
  echo "Next: make apply"
fi