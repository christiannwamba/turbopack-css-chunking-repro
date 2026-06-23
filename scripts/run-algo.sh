#!/usr/bin/env bash
# Usage: bash scripts/run-algo.sh <loose|graph> [pwRepeats] [lhRepeats]
# Builds the heavy app under the given algorithm, serves it over Caddy HTTP/2
# (https://localhost:8443 -> next start :3120), runs the Playwright + Lighthouse
# harnesses against /plp, then tears everything down.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ALGO="${1:-loose}"
PW_REPEATS="${2:-5}"
LH_REPEATS="${3:-3}"
APP_PORT=3120
ROUTE=/plp
BASE=https://localhost:8443

free_ports() {
  lsof -ti "tcp:$APP_PORT" 2>/dev/null | xargs kill -9 2>/dev/null || true
  caddy stop 2>/dev/null || true
  lsof -ti tcp:8443 2>/dev/null | xargs kill -9 2>/dev/null || true
}

free_ports
sleep 1

# --- build ---
echo "### building algo=$ALGO"
if [ "$ALGO" = "graph" ]; then
  ( cd "$ROOT/apps/shop" && rm -rf .next && POC_CSS_CHUNKING=graph POC_REQUEST_COST=0.01 \
      node node_modules/next/dist/bin/next build > "/tmp/build-$ALGO.log" 2>&1 )
  START_ENV="POC_CSS_CHUNKING=graph POC_REQUEST_COST=0.01"
else
  ( cd "$ROOT/apps/shop" && rm -rf .next && \
      node node_modules/next/dist/bin/next build > "/tmp/build-$ALGO.log" 2>&1 )
  START_ENV=""
fi
if [ $? -ne 0 ]; then echo "BUILD FAILED"; tail -20 "/tmp/build-$ALGO.log"; exit 1; fi
echo "build ok"

# --- serve ---
( cd "$ROOT/apps/shop" && env $START_ENV node node_modules/next/dist/bin/next start -p "$APP_PORT" > "/tmp/next-$ALGO.log" 2>&1 ) &
trap 'free_ports' EXIT
for i in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$APP_PORT$ROUTE" && break; sleep 0.5; done
caddy start --config "$ROOT/Caddyfile" > /tmp/caddy.log 2>&1
sleep 2
# confirm h2 reachable
curl -sk --http2 -o /dev/null -w "caddy check: proto=%{http_version} code=%{http_code}\n" "$BASE$ROUTE"

# --- chunk count (from served HTML) ---
LINKS=$(curl -sk "$BASE$ROUTE" | grep -o 'rel="stylesheet"' | wc -l | tr -d ' ')
echo "### $ALGO $ROUTE CSS <link> count: $LINKS"

# --- measure ---
node "$ROOT/scripts/measure-playwright.mjs" "$ALGO" "$BASE" "$ROUTE" "$PW_REPEATS"
node "$ROOT/scripts/measure-lighthouse.mjs" "$ALGO" "$BASE" "$ROUTE" "$LH_REPEATS"

echo "### done algo=$ALGO"
