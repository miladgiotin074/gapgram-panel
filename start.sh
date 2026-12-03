#!/usr/bin/env bash
# Start the GapGram API and Next.js panel together.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${APP_DIR}"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

WEB_PORT="${WEB_PORT:-3000}"
API_PORT="${API_PORT:-8787}"
export API_PORT PANEL_PASSWORD GAPGRAM_INGEST_TOKEN NEXT_PUBLIC_GAPGRAM_API WEB_PORT

API_PID=""
WEB_PID=""

cleanup() {
  if [[ -n "${API_PID}" ]]; then
    kill "${API_PID}" 2>/dev/null || true
  fi
  if [[ -n "${WEB_PID}" ]]; then
    kill "${WEB_PID}" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
}

trap cleanup EXIT INT TERM

node server/index.js &
API_PID=$!

./node_modules/.bin/next start -H 0.0.0.0 -p "${WEB_PORT}" &
WEB_PID=$!

while true; do
  if ! kill -0 "${API_PID}" 2>/dev/null; then
    wait "${API_PID}" || true
    exit 1
  fi
  if ! kill -0 "${WEB_PID}" 2>/dev/null; then
    wait "${WEB_PID}" || true
    exit 1
  fi
  sleep 2
done
