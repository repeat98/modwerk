#!/bin/bash
# Checks the constants are current and builds the host gcc libraries into build/: ft48.so (48 kHz, 32 frames) and
# ft44.so (44.1 kHz, 16 frames: the Octatrack's timing, for the conformance test against its model).
# usage: tests/build_host.sh (from any folder)
set -e
P=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p $P/build
(cd $P/tests && python3 -B gen_consts.py > $P/build/fx_fet76_consts.h)
cmp -s $P/build/fx_fet76_consts.h $P/src/fx_fet76_consts.h || { echo "src/fx_fet76_consts.h is stale: copy build/fx_fet76_consts.h over it"; exit 1; }
CF="-O2 -std=c99 -Wall -Wextra -Werror -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math -fPIC -shared -I$P/src"
nice gcc $CF -DFX_FET76_FS=48000 -DFX_FET76_FRAMES=32 -o $P/build/ft48.so $P/src/fx_fet76.c $P/tests/host_run.c
nice gcc $CF -DFX_FET76_FS=44100 -DFX_FET76_FRAMES=16 -o $P/build/ft44.so $P/src/fx_fet76.c $P/tests/host_run.c
echo "host builds: build/ft48.so build/ft44.so"
