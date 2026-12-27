#!/usr/bin/env bash
# Copy-paste helpers for VOID unit runs. Edit BASE/SCENE after inventory.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../../.." && pwd)"
PKG="$ROOT/public/octatrack-modules/void/0.1.0-experimental.mwrm"
# Own sockets for this worktree — do not steal another session's unit.
SOCKET="${SOCKET:-/tmp/void-modwerk-ot.sock}"
SHARE="${SHARE:-/tmp/void-modwerk-share.sock}"
EXPECT_SHA="333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c"
REC_TOOL="${REC_TOOL:-$HOME/.cache/modwerk-octatrack/tools/rec}"

cd "$ROOT"
echo "ROOT=$ROOT"
echo "PKG=$PKG"
echo "SOCKET=$SOCKET"
echo "SHARE=$SHARE"
got=$(shasum -a 256 "$PKG" | awk '{print $1}')
echo "sha=$got"
[[ "$got" == "$EXPECT_SHA" ]] || { echo "SHA mismatch (package rebuilt?)"; exit 1; }

case "${1:-}" in
  preflight)
    npm run module:doctor -- void
    npm run modules:compat -- void
    ;;
  serve)
    # Long-lived: session on SOCKET, secondary clients (test/price/MCP) on SHARE.
    npm run device -- serve --socket "$SOCKET" --share "$SHARE"
    ;;
  inventory)
    npm run device -- --socket "$SHARE" do inventory
    npm run device -- --socket "$SHARE" ui
    ;;
  test)
    npm run device:test -- --share "$SHARE" --testing-entry /tmp/void-device-test.md "$PKG"
    ;;
  qualify)
    # qualify talks to the session socket (not --share).
    MODWERK_DEV_SOCKET="$SOCKET" npm run device:qualify -- --keeps-ok --testing-entry /tmp/void-qualify.md "$PKG"
    ;;
  price)
    : "${BASE:?set BASE to inventory base identity}"
    : "${SCENE:?set SCENE to a short description of what played}"
    npm run device:price -- --socket "$SOCKET" --share "$SHARE" --write --base "$BASE" --scene "$SCENE" "$PKG"
    npm run device:price -- --socket "$SOCKET" --share "$SHARE" --write --curve T1,T3,T6,T7 --write-costs --base "$BASE" --scene "$SCENE" "$PKG"
    ;;
  rec)
    # MAIN+CUE over USB (needs macOS mic permission on this terminal). Then click-gate.
    out="${REC_OUT:-/tmp/void-rec.wav}"
    sec="${SECONDS_REC:-8}"
    [[ -x "$REC_TOOL" ]] || { echo "missing $REC_TOOL — run npm run upstream:tools"; exit 1; }
    "$REC_TOOL" "$sec" "$out" Octatrack
    PY="${UNIT_PY:-}"
    if [[ -z "$PY" ]]; then
      for cand in /tmp/modwerk-unit-py/bin/python /opt/homebrew/bin/python3 python3; do
        if [[ -x "$cand" ]] && "$cand" -c 'import numpy' 2>/dev/null; then PY=$cand; break; fi
      done
    fi
    [[ -n "$PY" ]] || { echo "numpy missing: python3 -m venv /tmp/modwerk-unit-py && /tmp/modwerk-unit-py/bin/pip install numpy"; exit 1; }
    "$PY" -B "$ROOT/scripts/octatrack-clicks.py" --expect "$sec" "$out"
    ;;
  trial)
    # module:dev talks through the share socket while serve holds the unit.
    npm run module:dev -- void --listed --seconds "${SECONDS_TRIAL:-600}" --socket "$SHARE"
    ;;
  *)
    echo "usage: $0 preflight|serve|inventory|test|qualify|price|rec|trial"
    echo "  price needs BASE=… SCENE=… env"
    echo "  defaults SOCKET=/tmp/void-modwerk-ot.sock SHARE=/tmp/void-modwerk-share.sock"
    exit 2
    ;;
esac
