#!/bin/bash
# Host builds of the port: vc48.so (the Digitakt II's 48 kHz) and vc44.so (44.1 kHz, for the comparison with the
# Octatrack's float model), as shared libraries for the Python tests. Same flags as the other ports' host builds:
# no FMA contraction, no fast math, so the host's float arithmetic is the SHARC's operation for operation.
set -e
export PATH=/usr/local/bin:/usr/bin:/bin
P=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$P/build"
CF="-O2 -std=c99 -Wall -Wextra -Werror -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math -fPIC -shared -I$P/src"
nice gcc $CF -DFX_VCA160_FS=48000 -o "$P/build/vc48.so" "$P/src/fx_vca160.c" "$P/tests/host_lib.c"
nice gcc $CF -DFX_VCA160_FS=44100 -o "$P/build/vc44.so" "$P/src/fx_vca160.c" "$P/tests/host_lib.c"
# The same with the undefined-behaviour sanitizer, for the property tests.
nice gcc $CF -fsanitize=undefined -fno-sanitize-recover=all -DFX_VCA160_FS=48000 -o "$P/build/vc48-ubsan.so" \
    "$P/src/fx_vca160.c" "$P/tests/host_lib.c"
ls -la "$P/build"
