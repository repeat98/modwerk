#!/bin/sh
# PHASER LITE host checks (tests/host-test.c), under the undefined-behaviour sanitizer.
# Run from anywhere inside a Modwerk checkout: sh sdk/analog-rytm-mkii/modules/phaser-lite/tests/run.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
base="$root/sdk/machines/analog-rytm-mkii"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
${CC:-cc} -std=gnu11 -O1 -g -fsanitize=undefined -fno-sanitize-recover=all -Wall -Wno-unused-function \
    -I"$base/include" -I"$base/elekloader/base" "$here/host-test.c" -lm -o "$out/host-test"
"$out/host-test"
