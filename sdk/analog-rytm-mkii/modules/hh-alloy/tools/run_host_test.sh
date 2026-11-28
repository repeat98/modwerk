#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Build and run the host tests with UBSan: the voice (tools/rom_test.c, src/ha_rom.c), then
# the synth engine that builds with -DHA_SYNTH (tools/host_test.c, src/ha_dsp.c). On macOS
# pass an SDK the linker reads, e.g.
# HA_CFLAGS="-isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk".
set -eu
cd "$(dirname "$0")/.."
out="${TMPDIR:-/tmp}/hh-alloy-host-test"
flags="${HA_CFLAGS:-} -std=c11 -O1 -g -Wall -Wextra -fsanitize=undefined -fno-sanitize-recover=undefined -DMW_DSP_HOST -I src -I ../../../machines/analog-rytm-mkii/include"
echo "== the voice (ha_rom.c)"
cc $flags tools/rom_test.c src/ha_rom.c -lm -o "$out-rom"
"$out-rom"
echo "== the synth engine (ha_dsp.c, -DHA_SYNTH)"
cc $flags -DHA_SYNTH tools/host_test.c src/ha_dsp.c -lm -o "$out-synth"
"$out-synth"
