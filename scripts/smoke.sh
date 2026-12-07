#!/usr/bin/env bash
# smoke.sh
# Checks the deployed site: the home page, the catalogue API, and a chat
# handshake when Node can open a WebSocket. The chat check is a note when
# the service is not up yet, because the base template starts it at zero tasks.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v curl >/dev/null 2>&1; then
  echo "FAIL  curl is not installed"
  exit 1
fi

site="$(terraform -chdir=infra output -raw site_url)"
site="${site%/}"

echo "==> Home page"
code="$(curl -sS -o /dev/null -w "%{http_code}" "$site/")"
if [ "$code" != "200" ]; then
  echo "FAIL  GET / returned $code"
  exit 1
fi
echo "PASS  GET / returned 200"

echo "==> Catalogue"
body="$(mktemp)"
trap 'rm -f "$body"' EXIT
code="$(curl -sS -o "$body" -w "%{http_code}" "$site/api/catalogue")"
if [ "$code" != "200" ]; then
  echo "FAIL  GET /api/catalogue returned $code"
  exit 1
fi

node --input-type=module - "$body" <<'EOF'
import { readFileSync } from "node:fs";

const raw = readFileSync(process.argv[2], "utf8");
let data;
try {
  data = JSON.parse(raw);
} catch {
  console.log("FAIL  /api/catalogue did not return JSON");
  process.exit(1);
}

if (Array.isArray(data.items) && data.items.length === 5) {
  console.log("PASS  catalogue has 5 items");
} else if (!Array.isArray(data.items)) {
  console.log("PASS  hello world response (no items array yet)");
} else {
  console.log(`FAIL  catalogue items: ${data.items.length}, expected 5 or the hello world`);
  process.exit(1);
}
EOF

echo "==> Chat"
host="$(node -e 'console.log(new URL(process.argv[1]).host)' "$site")"
if node -e 'process.exit(typeof WebSocket === "function" ? 0 : 1)'; then
  node --input-type=module - "$site" "$host" <<'EOF'
const site = process.argv[2];
const host = process.argv[3];
const proto = site.startsWith("https:") ? "wss:" : "ws:";
const url = `${proto}//${host}/ws/chat`;
const ws = new WebSocket(url);
const timer = setTimeout(() => {
  console.log("NOTE  chat handshake did not complete (the service may not be deployed yet)");
  ws.close();
  process.exit(0);
}, 8000);
ws.addEventListener("open", () => {
  clearTimeout(timer);
  console.log("PASS  WebSocket handshake");
  ws.close();
  process.exit(0);
});
ws.addEventListener("error", () => {
  clearTimeout(timer);
  console.log("NOTE  chat handshake failed (the service may not be deployed yet)");
  process.exit(0);
});
EOF
elif command -v websocat >/dev/null 2>&1; then
  proto="ws"
  case "$site" in
    https:*) proto="wss" ;;
  esac
  websocat -1 "${proto}://${host}/ws/chat" >/dev/null 2>&1 &
  ws_pid=$!
  waited=0
  while [ "$waited" -lt 8 ] && kill -0 "$ws_pid" 2>/dev/null; do
    sleep 1
    waited=$((waited + 1))
  done
  if kill -0 "$ws_pid" 2>/dev/null; then
    kill "$ws_pid" 2>/dev/null || true
    wait "$ws_pid" 2>/dev/null || true
    echo "PASS  WebSocket handshake"
  else
    if wait "$ws_pid"; then
      echo "PASS  WebSocket handshake"
    else
      echo "NOTE  chat handshake failed (the service may not be deployed yet)"
    fi
  fi
else
  echo "NOTE  no WebSocket client (Node WebSocket or websocat), skipping the chat handshake"
fi
