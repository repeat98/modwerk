# ab.sh TAG: the current scene, no USB audio, 3 x 12 s: longest frame, late entries, mean. Then transport stopped. zsh, from q-fmcx
SH=/tmp/modwerk-share.sock; D(){ node scripts/device.mjs do "$1" --socket $SH 2>&1 | grep -vE "^OCTATRACK" | cut -c1-230; }
D "STOP w500 PATTERN+TRIG4 w1200 PLAY w2500 guard late stats" >/dev/null
for i in 1 2 3; do echo "$1 #$i"; D "w12000 guard late stats"; done
D "STOP w300 health" | cut -c1-120
