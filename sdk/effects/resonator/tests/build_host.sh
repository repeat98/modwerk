#!/bin/bash
# The tables (gen_tables.py -> ../src/fx_resonator_tables.h) and the host build of the port: gcc, float32, no
# contraction (the SHARC has no fused multiply-add), into $RZ_BUILD (default ../build)/rz48.so for the Python tests.
# usage: tests/build_host.sh
set -e
T=$(cd "$(dirname "$0")" && pwd)
export RZ_BUILD=${RZ_BUILD:-$T/../build}
mkdir -p "$RZ_BUILD"
python3 -B "$T/gen_tables.py"
CF="-O2 -std=c99 -Wall -Wextra -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math -fPIC -shared -I$T/../src"
nice gcc $CF -o "$RZ_BUILD/rz48.so" "$T/../src/fx_resonator.c" "$T/host_run.c" -lm
echo "host build: $RZ_BUILD/rz48.so, state $(cd "$T" && python3 -B -c 'import rzlib; print(rzlib.Rz().size)') bytes"
