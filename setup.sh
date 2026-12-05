#!/usr/bin/env bash
# Install prerequisites, build the panel, and keep it running under systemd.
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  exec sudo bash "$0" "$@"
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This installer supports Ubuntu and Debian."
  exit 1
fi

if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemd is required to keep the panel running."
  exit 1
fi

INSTALL_DIR="/opt/gapgram-panel"
ENV_FILE="${INSTALL_DIR}/.env"
SERVICE="gapgram-panel"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg git

NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
fi
if [[ "${NODE_MAJOR}" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

cd "${INSTALL_DIR}"

SETTINGS="$(node scripts/write-env.mjs "${ENV_FILE}")"

CREATED="$(node -e "process.stdout.write(JSON.parse(process.argv[1]).created ? '1' : '0')" "${SETTINGS}")"
PORT="$(node -e "process.stdout.write(String(JSON.parse(process.argv[1]).port))" "${SETTINGS}")"
ADMIN_USER="$(node -e "process.stdout.write(JSON.parse(process.argv[1]).user)" "${SETTINGS}")"
ADMIN_PASSWORD="$(node -e "process.stdout.write(JSON.parse(process.argv[1]).password)" "${SETTINGS}")"
INGEST_KEY="$(node -e "process.stdout.write(JSON.parse(process.argv[1]).ingest)" "${SETTINGS}")"

chmod 600 "${ENV_FILE}"

npm install --include=dev
npm run build

if ! id gapgram >/dev/null 2>&1; then
  useradd --system --home-dir "${INSTALL_DIR}" --shell /usr/sbin/nologin gapgram
fi
mkdir -p "${INSTALL_DIR}/data"
chown -R gapgram:gapgram "${INSTALL_DIR}"

NODE_BIN="$(command -v node)"
cat > "/etc/systemd/system/${SERVICE}.service" <<UNIT
[Unit]
Description=GapGram panel
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=gapgram
Group=gapgram
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} ${INSTALL_DIR}/node_modules/next/dist/bin/next start -H 0.0.0.0 -p ${PORT}
Restart=always
RestartSec=3
KillMode=control-group

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable "${SERVICE}.service"
systemctl restart "${SERVICE}.service"

if command -v ufw >/dev/null 2>&1; then
  ufw allow "${PORT}/tcp" >/dev/null 2>&1 || true
fi

READY=0
for _ in $(seq 1 45); do
  if curl -fsS "http://127.0.0.1:${PORT}/login" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 1
done

if [[ "${READY}" -ne 1 ]]; then
  echo "The panel did not start. Recent logs:"
  journalctl -u "${SERVICE}" -n 80 --no-pager || true
  exit 1
fi

PUBLIC_HOST="$(curl -fsS --max-time 5 https://api.ipify.org || true)"
if [[ -z "${PUBLIC_HOST}" ]]; then
  PUBLIC_HOST="$(hostname -I 2>/dev/null | awk '{print $1}')"
fi

echo
echo "The panel is running."
echo "Page: http://${PUBLIC_HOST}:${PORT}"
echo "Username: ${ADMIN_USER}"
if [[ "${CREATED}" == "1" ]]; then
  echo "Password: ${ADMIN_PASSWORD}"
  echo "Ingest key: ${INGEST_KEY}"
else
  echo "Existing settings were kept."
fi
echo
echo "Android local.properties:"
echo "PANEL_URL=http://${PUBLIC_HOST}:${PORT}"
echo "PANEL_INGEST_KEY=${INGEST_KEY}"
echo
echo "Service: systemctl status ${SERVICE}"
echo "Update again with the same install command."
