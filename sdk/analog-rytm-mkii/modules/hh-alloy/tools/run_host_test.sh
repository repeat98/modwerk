#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Build and run the host tests of the voice (tools/rom_test.c, src/ha_rom.c) with UBSan. On
# macOS pass an SDK the linker reads, e.g.
# HA_CFLAGS="-isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk".
set -eu
cd "$(dirname "$0")/.."
out="${TMPDIR:-/tmp}/hh-alloy-host-test"
flags="${HA_CFLAGS:-} -std=c11 -O1 -g -Wall -Wextra -fsanitize=undefined -fno-sanitize-recover=undefined -DMW_DSP_HOST -I src -I ../../../machines/analog-rytm-mkii/include"
cc $flags tools/rom_test.c src/ha_rom.c -lm -o "$out-rom"
"$out-rom"
