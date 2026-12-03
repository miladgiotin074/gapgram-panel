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

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="/opt/gapgram-panel"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg rsync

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
    read -rsp "${prompt}" value < /dev/tty
    echo >&2
  elif [[ -n "${default}" ]]; then
    read -rp "${prompt} [${default}]: " value < /dev/tty
    value="${value:-${default}}"
  else
    read -rp "${prompt}: " value < /dev/tty
  fi
  printf "%s" "${value}"
}

write_env() {
  export PANEL_PASSWORD INGEST_TOKEN API_PORT WEB_PORT PUBLIC_API
  node <<'NODE'
const fs = require("fs");
const escape = (value) => JSON.stringify(String(value ?? ""));
const body = [
  "PANEL_PASSWORD=" + escape(process.env.PANEL_PASSWORD),
  "GAPGRAM_INGEST_TOKEN=" + escape(process.env.INGEST_TOKEN),
  "API_PORT=" + escape(process.env.API_PORT),
  "WEB_PORT=" + escape(process.env.WEB_PORT),
  "NEXT_PUBLIC_GAPGRAM_API=" + escape(process.env.PUBLIC_API)
].join("\n") + "\n";
fs.writeFileSync(".env", body, { mode: 0o600 });
NODE
  chmod 600 .env
}

systemctl stop gapgram-panel.service >/dev/null 2>&1 || true
systemctl reset-failed gapgram-panel.service >/dev/null 2>&1 || true

KEEP_SETTINGS=0
if [[ -f "${INSTALL_DIR}/.env" ]]; then
  KEEP_ANSWER="$(ask "Keep the current panel settings?" "Y")"
  if [[ "${KEEP_ANSWER}" =~ ^[Yy]$ ]]; then
    KEEP_SETTINGS=1
  fi
fi

if [[ "${KEEP_SETTINGS}" -eq 1 ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${INSTALL_DIR}/.env"
  set +a
  PUBLIC_API="${NEXT_PUBLIC_GAPGRAM_API}"
  INGEST_TOKEN="${GAPGRAM_INGEST_TOKEN}"
  SCHEME="${PUBLIC_API%%://*}"
  PUBLIC_HOST="${PUBLIC_API#*://}"
  PUBLIC_HOST="${PUBLIC_HOST%%:*}"
  PUBLIC_HOST="${PUBLIC_HOST%%/*}"
  echo "Keeping the saved panel settings."
else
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
fi

mkdir -p "${INSTALL_DIR}"
if [[ "${SOURCE_DIR}" != "${INSTALL_DIR}" ]]; then
  rsync -a --delete \
    --exclude ".git/" \
    --exclude "node_modules/" \
    --exclude ".next/" \
    --exclude "data/" \
    --exclude ".env" \
    "${SOURCE_DIR}/" "${INSTALL_DIR}/"
fi

cd "${INSTALL_DIR}"
chmod +x setup.sh start.sh
if [[ "${KEEP_SETTINGS}" -ne 1 ]]; then
  write_env
fi

npm install
npm run build

if ! id gapgram >/dev/null 2>&1; then
  useradd --system --home-dir "${INSTALL_DIR}" --shell /usr/sbin/nologin gapgram
fi
mkdir -p "${INSTALL_DIR}/data"
chown -R gapgram:gapgram "${INSTALL_DIR}"

cat > /etc/systemd/system/gapgram-panel.service <<UNIT
[Unit]
Description=GapGram panel
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=gapgram
Group=gapgram
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/.env
ExecStart=/bin/bash ${INSTALL_DIR}/start.sh
Restart=always
RestartSec=3
KillMode=control-group

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable gapgram-panel.service
systemctl restart gapgram-panel.service

if command -v ufw >/dev/null 2>&1; then
  ufw allow "${WEB_PORT}/tcp" >/dev/null 2>&1 || true
  ufw allow "${API_PORT}/tcp" >/dev/null 2>&1 || true
fi

echo "Waiting for the panel ports..."
READY=0
for _ in $(seq 1 45); do
  if curl -fsS "http://127.0.0.1:${WEB_PORT}" >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:${API_PORT}/api/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 1
done

if [[ "${READY}" -ne 1 ]]; then
  echo "The panel did not start. Recent logs:"
  journalctl -u gapgram-panel -n 80 --no-pager || true
  systemctl status gapgram-panel --no-pager || true
  exit 1
fi

echo
echo "The panel is running."
echo "Install path: ${INSTALL_DIR}"
echo "Page: ${SCHEME}://${PUBLIC_HOST}:${WEB_PORT}"
echo "Panel password: the saved panel password."
echo
echo "Put these two values in BuildVars.java in the Android app:"
echo "GAPGRAM_STATS_URL = \"${PUBLIC_API}\";"
echo "GAPGRAM_STATS_TOKEN = \"${INGEST_TOKEN}\";"
echo
echo "Service status: systemctl status gapgram-panel"
echo "If the page is still unreachable from outside, open ports ${WEB_PORT} and ${API_PORT} in the cloud firewall too."
