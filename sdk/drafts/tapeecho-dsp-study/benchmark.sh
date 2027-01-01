#!/usr/bin/env bash
# Keep the oracle, temporary files and all rendered audio out of the source tree.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$src/../../.." && pwd)"
oracle="$root/sdk/octatrack/modules/tapeecho"
mkdir -p "$root/.wrangler"
out="$(mktemp -d "$root/.wrangler/tape-echo-study.XXXXXXXX")"
echo "Results in $out"
cp "$src"/*.py "$out/"
cd "$out"
cc -O3 -Wall -Wextra -std=c11 -fwrapv -fPIC -shared -I"$oracle" \
    "$src/probe.c" "$oracle/cpu.c" -lm -o probe.so
python3 -B study.py
python3 -B verify.py
python3 -B cases.py
python3 -B audition.py
