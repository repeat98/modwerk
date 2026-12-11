#!/bin/bash
# The ring length (review problem 2): with the full-scale limit lifted (FULL_SCALE 1e30), sim_test.c's output must be
# the same bits with the port's ring as with a 16,384 ring, and must change with 8,914 (one less than the least
# length, built with the source's _Static_asserts commented out), which shows the bound is tight and the test sees it.
T=$(cd "$(dirname "$0")" && pwd); W=$(dirname "$T"); B=$W/build/ring; mkdir -p "$B/na"
CF="-O2 -std=c11 -Wall -Wextra -Wno-unknown-pragmas -ffp-contract=off -fno-fast-math -DHOST_MAIN -DFX_AIRWINDOWS_CHORUS_FULL_SCALE=1e30f"
sed 's/^_Static_assert/\/\/ _Static_assert/' "$W/src/fx_airwindows_chorus.c" > "$B/na/fx.c"; cp "$W/src/fx_airwindows_chorus.h" "$B/na/"
run() { nice gcc $CF $2 -I"$B/na" -o "$B/t$1" "$T/sim_test.c" "$B/na/fx.c" -lm && "$B/t$1" > "$B/out$1.txt"; }
run 16384 "-DFX_AIRWINDOWS_CHORUS_LINE=16384" && run port "" && run 8914 "-DFX_AIRWINDOWS_CHORUS_LINE=8914" || exit 1
L=$(grep -o 'define FX_AIRWINDOWS_CHORUS_LINE [0-9][0-9]*' "$W/src/fx_airwindows_chorus.h" | awk '{print $3}')
ok=1
if cmp -s "$B/out16384.txt" "$B/outport.txt"; then echo "ring $L: the same bits as 16384 ($(wc -l < "$B/outport.txt") lines)"; else echo "ring $L: DIFFERS from 16384"; ok=0; fi
if cmp -s "$B/out16384.txt" "$B/out8914.txt"; then echo "ring 8914: the same bits (the test cannot see a short ring)"; ok=0; else echo "ring 8914: differs from 16384 in $(diff "$B/out16384.txt" "$B/out8914.txt" | grep -c '^<') lines, as it must"; fi
if gcc -std=c11 -DFX_AIRWINDOWS_CHORUS_LINE=8914 -I"$W/src" -fsyntax-only "$W/src/fx_airwindows_chorus.c" 2>/dev/null; then echo "the source accepts 8914"; ok=0; else echo "the source refuses 8914 (static assertion)"; fi
[ $ok = 1 ] && echo PASS || { echo FAIL; exit 1; }
