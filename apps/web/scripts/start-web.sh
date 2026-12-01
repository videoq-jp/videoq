#!/bin/sh
set -eu

# Retain the official nginx entrypoint's CSP validation/template generation.
# Node is supervised alongside nginx so either process failing stops the image.
if [ "$#" -gt 0 ]; then exec /docker-entrypoint.sh "$@"; fi
: "${VIDEOQ_API_ORIGIN:?VIDEOQ_API_ORIGIN is required}"

HOST=127.0.0.1 PORT=3000 node /opt/videoq/apps/web/scripts/rsc-node-server.mjs &
renderer_pid=$!
/docker-entrypoint.sh nginx -g 'daemon off;' &
nginx_pid=$!
stop() {
  kill -TERM "$renderer_pid" "$nginx_pid" 2>/dev/null || true
  wait "$renderer_pid" "$nginx_pid" 2>/dev/null || true
}
trap stop EXIT
trap 'exit 0' INT TERM
while kill -0 "$renderer_pid" 2>/dev/null && kill -0 "$nginx_pid" 2>/dev/null; do sleep 1; done
exit 1
