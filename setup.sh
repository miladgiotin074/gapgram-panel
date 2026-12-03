#!/usr/bin/env bash
# Install GapGram panel prerequisites, ask for the runtime settings, and keep it running.
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  exec sudo bash "$0" "$@"
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This script supports Ubuntu and Debian only."
  exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${APP_DIR}"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg

NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
fi
if [[ "${NODE_MAJOR}" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

ask() {
  local prompt="$1"
  local default="${2:-}"
  local secret="${3:-}"
  local value=""
  if [[ "${secret}" == "secret" ]]; then
    read -rsp "${prompt}" value >&2
    echo >&2
  elif [[ -n "${default}" ]]; then
    read -rp "${prompt} [${default}]: " value >&2
    value="${value:-${default}}"
  else
    read -rp "${prompt}: " value >&2
  fi
  printf "%s" "${value}"
}

echo
echo "Enter the settings for the permanent panel service."
PANEL_PASSWORD="$(ask "Panel login password: " "" secret)"
while [[ -z "${PANEL_PASSWORD}" ]]; do
  echo "Password cannot be empty."
  PANEL_PASSWORD="$(ask "Panel login password: " "" secret)"
done

PUBLIC_HOST="$(ask "Server IP or domain, without http" "")"
while [[ -z "${PUBLIC_HOST}" ]]; do
  echo "Server address is required."
  PUBLIC_HOST="$(ask "Server IP or domain, without http" "")"
done
PUBLIC_HOST="${PUBLIC_HOST#http://}"
PUBLIC_HOST="${PUBLIC_HOST#https://}"
PUBLIC_HOST="${PUBLIC_HOST%%/*}"

WEB_PORT="$(ask "Panel web port" "3000")"
API_PORT="$(ask "Stats API port" "8787")"
GENERATED_TOKEN="$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
INGEST_TOKEN="$(ask "App stats token" "${GENERATED_TOKEN}")"

SCHEME="$(ask "Protocol" "http")"
if [[ "${SCHEME}" != "http" && "${SCHEME}" != "https" ]]; then
  SCHEME="http"
fi
PUBLIC_API="${SCHEME}://${PUBLIC_HOST}:${API_PORT}"

export PANEL_PASSWORD GAPGRAM_INGEST_TOKEN="${INGEST_TOKEN}" API_PORT WEB_PORT
export NEXT_PUBLIC_GAPGRAM_API="${PUBLIC_API}"

node <<'NODE'
const fs = require("fs");
const keys = ["PANEL_PASSWORD", "GAPGRAM_INGEST_TOKEN", "API_PORT", "WEB_PORT", "NEXT_PUBLIC_GAPGRAM_API"];
const body = keys.map((key) => key + "=" + JSON.stringify(process.env[key] || "")).join("\n") + "\n";
fs.writeFileSync(".env", body, { mode: 0o600 });
NODE
chmod 600 .env

npm install
npm run build

if ! id gapgram >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "${APP_DIR}" --shell /usr/sbin/nologin gapgram
fi
mkdir -p data
chown -R gapgram:gapgram "${APP_DIR}"

NODE_BIN="$(command -v node)"
CONCURRENTLY="${APP_DIR}/node_modules/.bin/concurrently"
NEXT_BIN="${APP_DIR}/node_modules/.bin/next"

cat > /etc/systemd/system/gapgram-panel.service <<UNIT
[Unit]
Description=GapGram panel
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=gapgram
Group=gapgram
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=${CONCURRENTLY} -n api,web "${NODE_BIN} server/index.js" "${NEXT_BIN} start -H 0.0.0.0 -p ${WEB_PORT}"
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable gapgram-panel.service
systemctl restart gapgram-panel.service

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow "${WEB_PORT}/tcp"
  ufw allow "${API_PORT}/tcp"
fi

echo
echo "The panel is running."
echo "Page: ${SCHEME}://${PUBLIC_HOST}:${WEB_PORT}"
echo "The panel password is the one you just entered."
echo
echo "Put these two values in BuildVars.java in the Android app:"
echo "GAPGRAM_STATS_URL = \"${PUBLIC_API}\";"
echo "GAPGRAM_STATS_TOKEN = \"${INGEST_TOKEN}\";"
echo
echo "Service status: systemctl status gapgram-panel"
