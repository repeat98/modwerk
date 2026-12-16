#!/bin/bash
# The tables (tests/gen_tables.py -> src/fx_vibrato_tables.h) and the host gcc builds of the port at 48 kHz and at the
# 44.1 kHz test rate, shared libraries in build/ for the Python tests. usage: tests/build_host.sh (from any folder)
set -e
D=$(cd "$(dirname "$0")/.." && pwd)
cd "$D"
mkdir -p build
python3 -B -I tests/gen_tables.py > build/fx_vibrato_tables.h
cmp -s build/fx_vibrato_tables.h src/fx_vibrato_tables.h || { echo "src/fx_vibrato_tables.h is stale: copy build/fx_vibrato_tables.h over it"; exit 1; }
CF="-O2 -std=c99 -Wall -Wextra -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math -fPIC -shared -Isrc"
nice gcc $CF -DFX_VIBRATO_FS=48000 -o build/vb48.so src/fx_vibrato.c tests/host_run.c
nice gcc $CF -DFX_VIBRATO_FS=44100 -o build/vb44.so src/fx_vibrato.c tests/host_run.c
echo "host builds: build/vb48.so build/vb44.so"
