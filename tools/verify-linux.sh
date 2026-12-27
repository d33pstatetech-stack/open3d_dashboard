#!/usr/bin/env bash
# Run from an isolated runtime directory; never reuse another instance's state.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${GEOMESHY_BIN:?Set GEOMESHY_BIN to the absolute path of a built GeoMeshy binary}"
[[ "$GEOMESHY_BIN" = /* && -x "$GEOMESHY_BIN" ]] || { echo 'GEOMESHY_BIN must be an absolute executable path' >&2; exit 1; }
export GEOMESHY_BIN
export CONTROL_PLANE_HOST=127.0.0.1
export CONTROL_PLANE_PORT="${CONTROL_PLANE_PORT:-4317}"
export CONTROL_PLANE_URL="http://127.0.0.1:$CONTROL_PLANE_PORT"
export CONTROL_PLANE_DATA_DIR
CONTROL_PLANE_DATA_DIR=$(mktemp -d "${TMPDIR:-/tmp}/3dcp-verify.XXXXXXXX")
export OPENCODE_PROJECT_CONFIG="$CONTROL_PLANE_DATA_DIR/opencode.jsonc"
export NODE_ENV=production
export VITE_API_MOCK=0
npm run typecheck
npm run lint
npm test
npm run test --workspace web
npm run build
node server/dist/index.js > "$CONTROL_PLANE_DATA_DIR/server.log" 2>&1 &
pid=$!
cleanup() {
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  printf 'Verification data and server log: %s\n' "$CONTROL_PLANE_DATA_DIR"
}
trap cleanup EXIT
ready=0
for ((i=0; i<40; i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  if curl --fail --silent --max-time 1 "$CONTROL_PLANE_URL/api/health" >/dev/null; then
    ready=1
    break
  fi
  sleep .25
done
[[ "$ready" = 1 ]] || { cat "$CONTROL_PLANE_DATA_DIR/server.log" >&2; exit 1; }
curl --fail --silent --show-error "$CONTROL_PLANE_URL/" >/dev/null
npm run test:ui
