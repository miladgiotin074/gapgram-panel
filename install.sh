#!/usr/bin/env bash
# One-line installer and updater for the GapGram panel.
# curl -fsSL https://raw.githubusercontent.com/miladgiotin074/gapgram-panel/main/install.sh | bash
set -euo pipefail

REPO_URL="https://github.com/miladgiotin074/gapgram-panel.git"
INSTALL_DIR="/opt/gapgram-panel"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this as root:"
  echo "curl -fsSL https://raw.githubusercontent.com/miladgiotin074/gapgram-panel/main/install.sh | sudo bash"
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This installer supports Ubuntu and Debian only."
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git

mkdir -p "${INSTALL_DIR}"
if [[ -d "${INSTALL_DIR}/.git" ]]; then
  echo "Updating the GapGram panel."
  git -c safe.directory="${INSTALL_DIR}" -C "${INSTALL_DIR}" fetch origin main
  git -c safe.directory="${INSTALL_DIR}" -C "${INSTALL_DIR}" reset --hard origin/main
else
  echo "Installing the GapGram panel."
  rm -rf "${INSTALL_DIR}"
  git clone --branch main "${REPO_URL}" "${INSTALL_DIR}"
fi

exec bash "${INSTALL_DIR}/setup.sh"
