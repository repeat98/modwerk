#!/bin/bash
# Host builds with -fsanitize=address,undefined: sim_test.c (its output must equal the plain build's) and, with REPO
# (a checkout whose sdk/effects holds this effect), the dispatcher's path through the entries with the repo's
# insert_vectors.c and with review_vectors.c. Every run must exit 0.
T=$(cd "$(dirname "$0")" && pwd); W=$(dirname "$T"); B=$W/build/san; mkdir -p "$B"
SF="-O1 -g -std=c11 -ffp-contract=off -fno-fast-math -fno-omit-frame-pointer -fsanitize=address,undefined -fno-sanitize-recover=all -w"
ok=1
nice gcc $SF -DHOST_MAIN -I"$W/src" -o "$B/sim_test" "$T/sim_test.c" "$W/src/fx_airwindows_chorus.c" -lm || exit 1
if "$B/sim_test" > "$B/sim_test.out" && cmp -s "$B/sim_test.out" <("$W/build/sim_test_host"); then echo "sim_test: exit 0, output equals the plain build's"; else echo "sim_test: FAIL"; ok=0; fi
if [ -n "$REPO" ]; then
  for v in insert_vectors review_vectors; do
    src=$([ $v = insert_vectors ] && echo "insert_vectors.c" || echo "$T/review_vectors.c")
    printf '#include "fx_airwindows_chorus.h"\n#include "fx_insert.h"\n#define FX_ENTRY fx_airwindows_chorus_run\n#define FX_INIT fx_airwindows_chorus_start\n#define FX_STATE_BYTES (sizeof(struct fx_airwindows_chorus))\n#define FX_INITIALS { 64, 64, 0, 0, 0, 127, 0, 0, 0, 0, 0, 0 }\n#include "%s"\n' "$src" > "$B/unit_$v.c"
    nice gcc $SF -I"$W/src" -I"$REPO/sdk/effects/include" -I"$REPO/sdk/effects/tests" -o "$B/$v" "$B/unit_$v.c" "$W/src/fx_airwindows_chorus.c" -lm || exit 1
    if "$B/$v" > "$B/$v.out"; then echo "$v through the entries: exit 0, $(grep -c . "$B/$v.out") lines, $(grep -c 'nonfinite=00000000' "$B/$v.out") with nonfinite=0"; else echo "$v: FAIL (exit $?)"; ok=0; fi
  done
else
  echo "REPO not set: the entries' sanitizer runs skipped"
fi
[ $ok = 1 ] && echo PASS || { echo FAIL; exit 1; }
