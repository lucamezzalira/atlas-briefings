#!/usr/bin/env bash
# verify.sh
# One deterministic gate for a unit of work: the tests of every service in apps/, the rules in
# scripts/guardrails.sh once a person has added it, plus ESLint, TFLint and Checkov for as long
# as they are configured and installed.
# It prints one report and exits 0 only when nothing failed. A skipped check is not a pass.
# It changes nothing in your account and never runs terraform apply. Run it with: make verify
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
LOGDIR=.verify
mkdir -p "$LOGDIR"
rm -f "$LOGDIR"/*.log

passed=0; failed=0; skipped=0; skipped_list=""

pass() { echo "PASS  $1"; passed=$((passed + 1)); }
skip() { echo "SKIP  $1  ($2)"; skipped=$((skipped + 1)); skipped_list="${skipped_list}  - $1: $2"$'\n'; }

# run NAME head|tail COMMAND [ARGS...]
# Runs a shell function or a command in a subshell, keeps the full output in .verify/,
# and on failure prints 40 lines of it (the first 40 for head, the last 40 for tail).
run() {
  local name=$1 where=$2; shift 2
  local log="$LOGDIR/$(printf '%s' "$name" | tr -c 'A-Za-z0-9' '-').log"
  if ( "$@" ) >"$log" 2>&1; then
    pass "$name"
  else
    echo "FAIL  $name"
    failed=$((failed + 1))
    if grep -qE '^ *not ok ' "$log"; then
      echo "      Failed tests:"
      grep -E '^ *not ok ' "$log" | head -n 30 | sed 's/^ *//; s/^/        /'
    fi
    echo "      Output ($where 40 lines, full log in $log):"
    if [ "$where" = head ]; then head -n 40 "$log"; else tail -n 40 "$log"; fi | sed 's/^/      | /'
  fi
}

deps() {
  [ -d node_modules ] && return 0
  if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
}

# The tests under apps/*/test must be the ones written by the test author. Two ways to break that:
# an edit that is still in the working tree, and an edit that was already committed.
# A person who approves a change to a test lists the commit in VERIFY_APPROVED_TEST_COMMITS.
tests_locked() {
  local bad=0 changed commits c
  changed=$(git diff --name-only --diff-filter=MDRT HEAD -- ':(glob)apps/*/test/**')
  if [ -n "$changed" ]; then
    bad=1
    echo "These committed test files were changed or deleted since the last commit:"
    echo "$changed"
    echo
  fi
  commits=$(git log --no-renames --diff-filter=MD --format=%h -- ':(glob)apps/*/test/**' 2>/dev/null)
  for c in $commits; do
    case " ${VERIFY_APPROVED_TEST_COMMITS:-} " in *" $c "*) continue ;; esac
    if [ "$bad" = 0 ]; then echo "A commit changed or deleted a test after the test author wrote it:"; fi
    bad=1
    git show --no-renames --diff-filter=MD --name-only --format='  commit %h: %s' "$c" -- ':(glob)apps/*/test/**' | grep -v '^$'
  done
  if [ "$bad" = 1 ]; then
    echo
    echo "Tests are written by a separate test author, so the code has to change, not the tests."
    echo "Put a file back with: git checkout \$(git log --diff-filter=A --format=%h -- <file> | tail -n 1) -- <file>"
    echo "If a test is wrong, stop and tell the person. They decide, and approve the commit with"
    echo "VERIFY_APPROVED_TEST_COMMITS=\"<commit id>\" make verify"
    return 1
  fi
}

test_service() {
  cd "$1" || return 1
  if [ ! -f package.json ]; then
    echo "This service has tests in test/ but no package.json yet. Create the service first."
    return 1
  fi
  if ! node -e 'process.exit((require("./package.json").scripts||{}).test ? 0 : 1)'; then
    echo "package.json has no \"test\" script, but this service has tests in test/. Add: \"test\": \"node --test\""
    return 1
  fi
  deps && npm test
}

lint_root() { deps && npm run lint; }

tflint_infra() {
  local cfg="$ROOT/.tflint.hcl"
  [ -f infra/.tflint.hcl ] && cfg="$ROOT/infra/.tflint.hcl"
  cd infra && tflint --config="$cfg"
}

checkov_infra() {
  if command -v checkov >/dev/null 2>&1; then
    LOG_LEVEL=ERROR checkov -d infra --framework terraform --compact --quiet --skip-download --config-file .checkov.yaml
  else
    LOG_LEVEL=ERROR uvx checkov -d infra --framework terraform --compact --quiet --skip-download --config-file .checkov.yaml
  fi
}

echo "verify: tests, then the quality checks that are configured"
echo

# 1. The tests have not been edited by the builder
if git rev-parse --verify -q HEAD >/dev/null 2>&1 && [ -n "$(git ls-files ':(glob)apps/*/test/**' 2>/dev/null | head -n 1)" ]; then
  run "tests are unchanged" head tests_locked
else
  skip "tests are unchanged" "no committed tests yet. Commit the test author's files first"
fi

# 2. Tests of every service
found=0
for dir in apps/*/; do
  dir=${dir%/}
  has_tests=0
  ls "$dir"/test/*.js >/dev/null 2>&1 && has_tests=1
  [ -f "$dir/package.json" ] || [ "$has_tests" = 1 ] || continue
  found=1
  has_script=0
  ( cd "$dir" && node -e 'process.exit((require("./package.json").scripts||{}).test ? 0 : 1)' ) 2>/dev/null && has_script=1
  if [ "$has_tests" = 0 ] && [ "$has_script" = 0 ]; then
    skip "tests: $dir" "no tests yet"
  else
    run "tests: $dir" tail test_service "$dir"
  fi
done
[ "$found" = 1 ] || skip "tests" "no service with a package.json in apps/"

# 3. ESLint (configured in step 3: a root package.json with a lint script)
if [ -f package.json ] && node -e 'process.exit((require("./package.json").scripts||{}).lint ? 0 : 1)' 2>/dev/null; then
  run "eslint (npm run lint)" tail lint_root
else
  skip "eslint" "not configured yet. Step 3 adds it"
fi

# 4. TFLint
if [ -f .tflint.hcl ] || [ -f infra/.tflint.hcl ]; then
  if command -v tflint >/dev/null 2>&1; then
    run "tflint (infra/)" head tflint_infra
  else
    skip "tflint" "configured, but tflint is not installed. See SETUP.md"
  fi
else
  skip "tflint" "not configured yet. Step 3 adds it"
fi

# 5. Checkov
if [ -f .checkov.yaml ]; then
  if command -v checkov >/dev/null 2>&1 || command -v uvx >/dev/null 2>&1; then
    run "checkov (infra/)" head checkov_infra
  else
    skip "checkov" "configured, but neither checkov nor uvx is installed. See SETUP.md"
  fi
else
  skip "checkov" "not configured yet. Step 3 adds it"
fi

# 6. Guardrails: the Nevers of AGENTS.md that a script can catch (added in step 3b)
if [ -f scripts/guardrails.sh ]; then
  run "guardrails (scripts/guardrails.sh)" head bash scripts/guardrails.sh
else
  skip "guardrails" "not added yet. Step 3b adds scripts/guardrails.sh"
fi

echo
if [ "$failed" -gt 0 ]; then result=FAIL; else result=PASS; fi
echo "RESULT: $result  ($passed passed, $failed failed, $skipped skipped)"
if [ -n "$skipped_list" ]; then
  echo "A skipped check is not a passing check:"
  printf '%s' "$skipped_list"
fi
if [ "$failed" -gt 0 ]; then
  echo
  echo "Next: fix the cause in the code or in infra/, then run make verify again."
  echo "Do not edit or delete a test, and do not switch a check off without the person's approval."
  echo "If a test or a check looks wrong, stop and tell the person."
  exit 1
fi
# Remember which state passed, so that the end-of-session hook does not run everything twice.
if [ -x scripts/fingerprint.sh ]; then scripts/fingerprint.sh > "$LOGDIR/last-pass" 2>/dev/null || true; fi
exit 0
