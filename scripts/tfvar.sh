#!/usr/bin/env bash
# tfvar.sh
# Print one value from a tfvars file. Empty if the file or key is missing.
# Sourced by configure, preflight, and prefix-check. BSD sed on macOS does not
# extract these quoted values, so this uses only bash.

tfvar_value() {
  local key="$1"
  local file="$2"
  local line val
  [ -f "$file" ] || return 0
  line="$(grep -E "^[[:space:]]*${key}[[:space:]]*=" "$file" 2>/dev/null | head -1 || true)"
  [ -n "$line" ] || return 0
  line="${line//$'\r'/}"
  val="${line#*=}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  case "$val" in
    \"*\") val="${val#\"}"; val="${val%\"}" ;;
    \'*\') val="${val#\'}"; val="${val%\'}" ;;
  esac
  printf '%s' "$val"
}
