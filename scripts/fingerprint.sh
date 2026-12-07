#!/usr/bin/env bash
# fingerprint.sh
# Prints one hash of the state of the repository: HEAD, every change to tracked files and every
# untracked file (except .verify/). Two runs print the same hash only when nothing changed between them.
# verify.sh stores it when everything passes, and agent-stop-gate.sh compares against it.
cd "$(dirname "$0")/.." || exit 1
hasher() { if command -v shasum >/dev/null 2>&1; then shasum; else sha1sum; fi; }
{
  git rev-parse HEAD 2>/dev/null
  git diff HEAD 2>/dev/null
  git ls-files -o --exclude-standard 2>/dev/null | grep -v '^\.verify/' | while IFS= read -r f; do
    if [ -f "$f" ]; then printf '%s ' "$f"; hasher < "$f"; fi
  done
} | hasher | cut -d' ' -f1
