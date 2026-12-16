#!/bin/bash
set -euo pipefail

SERVER="api@vps-e96b8579.vps.ovh.net"
REMOTE_DIR="/home/labs/www/cpu-bench"
LOCAL_DIR="$(cd "$(dirname "$0")" && pwd)"

python3 "${LOCAL_DIR}/scripts/validate.py"

echo "Deploying to ${SERVER}:${REMOTE_DIR} ..."

# Tylko pliki strony; --delete działa wyłącznie wewnątrz REMOTE_DIR.
rsync -avz --delete --exclude .DS_Store \
  "${LOCAL_DIR}/index.html" "${LOCAL_DIR}/css" "${LOCAL_DIR}/js" "${LOCAL_DIR}/data" \
  "${SERVER}:${REMOTE_DIR}/"

ssh "${SERVER}" "chmod -R 755 ${REMOTE_DIR} && find ${REMOTE_DIR} -type f -exec chmod 644 {} +"

echo "Done: https://labs.muutex.com/cpu-bench/"
