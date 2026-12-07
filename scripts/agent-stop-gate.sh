#!/usr/bin/env bash
# agent-stop-gate.sh <claude|cursor|codex>
# Runs when a coding agent says it is finished. If anything changed since the last passing
# `make verify`, it runs the gate. On a failure it hands the report back to the agent so that
# the agent keeps working, instead of stopping with broken work.
#   claude, codex: prints {"decision":"block","reason":"<report>"}
#   cursor:        prints {"followup_message":"<report>"}
# It prints {} when there is nothing to report. It gives up after 3 failed attempts in a row
# (15 minutes without a failure resets the count), so it cannot loop forever.
# It reads the hook input on stdin and ignores it. It changes nothing except .verify/.
tool=${1:-claude}
cat >/dev/null 2>&1
cd "$(dirname "$0")/.." || { echo '{}'; exit 0; }
LOGDIR=.verify
mkdir -p "$LOGDIR"
count_file="$LOGDIR/stop-gate.count"
max=3

now=$(scripts/fingerprint.sh 2>/dev/null)
if [ -n "$now" ] && [ "$now" = "$(cat "$LOGDIR/last-pass" 2>/dev/null)" ]; then echo '{}'; exit 0; fi

# 15 minutes without a failure means a new piece of work: start counting again.
if [ -f "$count_file" ] && [ -n "$(find "$count_file" -mmin +15 2>/dev/null)" ]; then rm -f "$count_file"; fi
tries=$(cat "$count_file" 2>/dev/null || echo 0)
if [ "$tries" -ge "$max" ]; then
  echo "agent-stop-gate: gave up after $max failed attempts. Tell the person." >&2
  echo '{}'; exit 0
fi

if ! command -v make >/dev/null 2>&1; then echo '{}'; exit 0; fi
make verify >"$LOGDIR/stop-gate.out" 2>&1
if [ $? -eq 0 ]; then
  rm -f "$count_file"
  echo '{}'; exit 0
fi

tries=$((tries + 1))
echo "$tries" >"$count_file"
{
  echo "make verify failed (attempt $tries of $max). Read the report, fix the cause in the code or in infra/, and run make verify again."
  echo "Never edit, skip or delete a test. Never switch a check off without asking the person. If a test or a check looks wrong, stop and tell the person."
  echo
  tail -n 60 "$LOGDIR/stop-gate.out"
} >"$LOGDIR/stop-gate.msg"

key=decision
[ "$tool" = cursor ] && key=followup_message
node -e '
  const fs = require("fs");
  const msg = fs.readFileSync(process.argv[1], "utf8");
  const out = process.argv[2] === "followup_message" ? { followup_message: msg } : { decision: "block", reason: msg };
  process.stdout.write(JSON.stringify(out));
' "$LOGDIR/stop-gate.msg" "$key"
exit 0
