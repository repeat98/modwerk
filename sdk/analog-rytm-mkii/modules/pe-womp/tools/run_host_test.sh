#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Build and run PE WOMP's host tests (tools/host_test.c) with UBSan. With a directory argument they also render the
# fixed-point voice's versions of tools/proto.py's files there. On macOS pass an SDK the linker reads if
# needed, e.g. PW_CFLAGS="-isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk".
set -eu
cd "$(dirname "$0")/.."
out="${TMPDIR:-/tmp}/pe-womp-host-test"
cc ${PW_CFLAGS:-} -std=c11 -O1 -g -Wall -Wextra -fsanitize=undefined -fno-sanitize-recover=undefined -DMW_DSP_HOST \
   -I src -I ../../../machines/analog-rytm-mkii/include tools/host_test.c src/pw_dsp.c -lm -o "$out"
if [ $# -gt 0 ]; then mkdir -p "$1"; fi
"$out" "$@"
