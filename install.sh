#!/usr/bin/env bash
# Install or update the panel with one line:
# curl -fsSL https://raw.githubusercontent.com/miladgiotin074/gapgram-panel/main/install.sh | bash
set -euo pipefail

REPO_URL="https://github.com/miladgiotin074/gapgram-panel.git"
INSTALL_DIR="/opt/gapgram-panel"
BRANCH="main"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this as root:"
  echo "curl -fsSL https://raw.githubusercontent.com/miladgiotin074/gapgram-panel/main/install.sh | sudo bash"
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This installer supports Ubuntu and Debian."
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git

if [[ -d "${INSTALL_DIR}/.git" ]]; then
  echo "Updating the panel."
  git -c safe.directory="${INSTALL_DIR}" -C "${INSTALL_DIR}" fetch origin "${BRANCH}"
  git -c safe.directory="${INSTALL_DIR}" -C "${INSTALL_DIR}" reset --hard "origin/${BRANCH}"
else
  echo "Installing the panel."
  rm -rf "${INSTALL_DIR}"
  git clone --branch "${BRANCH}" "${REPO_URL}" "${INSTALL_DIR}"
fi

exec bash "${INSTALL_DIR}/setup.sh"
