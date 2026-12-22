# takes.sh TAG PKG: one USB Audio session, 4 x 10 s recordings of C04, with late/guard after each. zsh from q-fmcx
S=$SCRATCH; O=~/.cache/modwerk-local/ot/q-trials/audio; SH=/tmp/modwerk-share.sock; mkdir -p $O
D(){ node scripts/device.mjs do "$1" --socket $SH 2>&1 | grep -vE "^OCTATRACK" | cut -c1-200; }
node scripts/device.mjs test $2 --seconds 70 --socket $SH > $O/$1.log 2>&1 &
for i in $(seq 1 25); do sleep 1; grep -q "active: yes" $O/$1.log && break; done; sleep 2
D "STOP w500 PATTERN+TRIG4 w1200 PLAY w2500 guard late stats" >/dev/null
for n in 1 2 3 4; do ~/.cache/modwerk-octatrack/tools/rec 10 $O/$1-$n.wav Octatrack 2>&1 | grep -c DONE | tr '\n' ' '; D "guard late stats" | grep -oE "frame max [0-9.]+ %|latest entry [0-9.]+ us|[0-9]+ in the window|[0-9]+ waited|stats cpu [0-9]+" | tr '\n' ' '; echo; done
D "STOP w300 health" | cut -c1-60; kill -INT %1 2>/dev/null; wait; grep -A1 verdict $O/$1.log | cut -c1-200
