#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# One-shot CX OSC USB audio trial (rolled back; never Keep).
#
# When the unit answers on USB with a Modwerk vendor interface:
#   1. start serve --share
#   2. RAM-boot hooks twin (pr2352-hooks-audio-exact-b)
#   3. wait panel hold + savepart
#   4. try the pinned CX package (timed; no --accept)
#   5. arm trigs 1/5/9/13 on T1, place CX, run audio scenarios + rec gates
#   6. STOP; recover / let timed try roll back
#
# From the cx-osc worktree:
#   bash sdk/drafts/cx-osc/scripts/cx-osc-usb-audio-trial.sh
# Env: PKG=… TWIN=… SHARE=… TRY_SECONDS=900 OUT=/tmp/cx-osc-audio

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

SHARE="${SHARE:-/tmp/modwerk-share.sock}"
DEV="${MODWERK_DEV_SOCKET:-/tmp/modwerk-dev.sock}"
PKG="${PKG:-/Users/iliamurzinov/modwerk-builds/cx-osc-lfo-frame-rts-20261203.mwrm}"
TWIN="${TWIN:-/Users/iliamurzinov/modwerk-builds/pr2352-hooks-audio-exact-b-20261130}"
TRY_SECONDS="${TRY_SECONDS:-900}"
OUT="${OUT:-/tmp/cx-osc-audio}"
AUDIO_PY="$ROOT/sdk/drafts/cx-osc/scripts/cx-osc-audio-scenarios.py"
SERVE_LOOP_PID=""
TRY_PID=""

die() { echo "FAIL: $*" >&2; exit 1; }

stop_serve() {
  pkill -f "scripts/device.mjs serve --share ${SHARE}" 2>/dev/null || true
  pkill -f 'octatrack-usb-bridge.py' 2>/dev/null || true
  sleep 1
  rm -f "$SHARE" "$DEV" /tmp/modwerk-ot.sock
}

cleanup() {
  if [[ -n "${TRY_PID}" ]] && kill -0 "$TRY_PID" 2>/dev/null; then
    kill "$TRY_PID" 2>/dev/null || true
    wait "$TRY_PID" 2>/dev/null || true
  fi
  npm run -s device -- --socket "$SHARE" do 'STOP w300' 2>/dev/null || true
  npm run -s device -- --socket "$SHARE" recover 2>/dev/null || true
}
trap cleanup EXIT

[[ -f "$PKG" ]] || die "missing package $PKG — npm run module:dev -- cx-osc --build-only"
[[ -f "$TWIN/MAIN.raw" ]] || die "missing twin MAIN.raw under $TWIN"
[[ -x "$HOME/.cache/modwerk-octatrack/tools/rec" ]] || die "missing rec tool"
[[ -f "$AUDIO_PY" ]] || die "missing $AUDIO_PY"

unit_ready() {
  # Bridge probe: success means a Modwerk vendor interface is openable.
  stop_serve
  if npm run -s device -- serve --share "$SHARE" >/tmp/cx-osc-serve-probe.log 2>&1 & then
    local probe=$!
    for _ in 1 2 3 4 5 6 7 8; do
      if [[ -S "$SHARE" || -S "$DEV" ]]; then
        kill "$probe" 2>/dev/null || true
        wait "$probe" 2>/dev/null || true
        stop_serve
        return 0
      fi
      sleep 0.5
    done
    kill "$probe" 2>/dev/null || true
    wait "$probe" 2>/dev/null || true
  fi
  stop_serve
  return 1
}

echo "==> wait for Modwerk USB unit"
for i in $(seq 1 90); do
  if unit_ready; then
    echo "unit ready (try $i)"
    break
  fi
  printf '.'
  sleep 2
  if [[ "$i" -eq 90 ]]; then
    die "no Modwerk vendor interface after ~3 min — plug the unit / leave stock flash? then re-run"
  fi
done
echo

echo "==> start serve --share $SHARE"
stop_serve
(
  while [[ -f scripts/device.mjs ]]; do
    npm run -s device -- serve --share "$SHARE"
    echo "serve exited $? at $(date)" >&2
    sleep 1
  done
) >/tmp/cx-osc-serve.log 2>&1 &
SERVE_LOOP_PID=$!
for i in $(seq 1 40); do
  [[ -S "$SHARE" || -S "$DEV" ]] && break
  sleep 0.5
done
[[ -S "$SHARE" || -S "$DEV" ]] || die "serve did not create a socket; see /tmp/cx-osc-serve.log"

echo "==> status before boot"
npm run -s device -- --socket "$SHARE" status | head -20

echo "==> RAM-boot hooks twin"
npm run -s device -- --socket "$SHARE" boot "$TWIN"
for i in $(seq 1 60); do
  if [[ -S "$SHARE" || -S "$DEV" ]] && npm run -s device -- --socket "$SHARE" status >/tmp/cx-osc-status-after-boot.txt 2>&1; then
    head -15 /tmp/cx-osc-status-after-boot.txt
    break
  fi
  sleep 1
done

echo "==> wait ~26s panel hold, then savepart"
sleep 26
npm run -s device -- --socket "$SHARE" do 'STOP w200 NO w200 savepart w1500'

echo "==> timed try (no Keep) ${TRY_SECONDS}s"
npm run -s device -- --socket "$SHARE" try "$PKG" --seconds "$TRY_SECONDS" \
  >/tmp/cx-osc-try.log 2>&1 &
TRY_PID=$!
found=0
for i in $(seq 1 90); do
  if ! kill -0 "$TRY_PID" 2>/dev/null; then
    tail -50 /tmp/cx-osc-try.log
    die "try exited early"
  fi
  inv="$(npm run -s device -- --socket "$SHARE" do inventory 2>/dev/null || true)"
  if echo "$inv" | grep -qiE 'CX|117bbb1a'; then
    echo "$inv" | tail -5
    found=1
    break
  fi
  sleep 1
done
[[ "$found" -eq 1 ]] || die "CX never appeared in inventory; see /tmp/cx-osc-try.log"

export MODWERK_SHARE_SOCKET="$SHARE"
SOCK="$DEV"
[[ -S "$SOCK" ]] || SOCK="$SHARE"
export MODWERK_DEV_SOCKET="$SOCK"

echo "==> audio scenarios → $OUT"
mkdir -p "$OUT"
python3 -u -B "$AUDIO_PY" \
  --socket "$SOCK" \
  --mwrm "$PKG" \
  --arm-trigs \
  --track 1 \
  --out "$OUT" | tee "$OUT/run.log"

echo "==> STOP"
npm run -s device -- --socket "$SHARE" do 'STOP w300' || true
echo "DONE: $OUT/*-summary.json"
ls -lt "$OUT" | head -20
