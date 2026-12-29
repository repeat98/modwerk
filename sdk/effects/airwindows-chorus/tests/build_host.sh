#!/bin/bash
# Host builds of the port (gcc, no FMA, no fast math) into ../build: the ctypes library for the Python checks, the
# host half of sim_test.c, and the level checks gain.c and fresp.c.
set -e
T=$(cd "$(dirname "$0")" && pwd); W=$(dirname "$T"); B=$W/build
mkdir -p "$B"
CF="-O2 -std=c11 -Wall -Wextra -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math"
nice gcc $CF -fPIC -shared -I"$W/src" -o "$B/ac48.so" "$W/src/fx_airwindows_chorus.c" "$T/host_run.c" -lm
nice gcc $CF -DHOST_MAIN -I"$W/src" -o "$B/sim_test_host" "$T/sim_test.c" "$W/src/fx_airwindows_chorus.c" -lm
nice gcc $CF -I"$W/src" -o "$B/gain" "$T/gain.c" "$W/src/fx_airwindows_chorus.c" -lm
nice gcc $CF -I"$W/src" -o "$B/fresp" "$T/fresp.c" "$W/src/fx_airwindows_chorus.c" -lm
echo "host builds in $B"
