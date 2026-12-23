# hold.sh TAG TO STEP: hold a late entry until TO us (190..363), pattern playing, one stretch run. Stops at a stall and saves the evidence. zsh, from q-hold
B=$HOME/.cache/modwerk-local/ot/q-hold/base; SH=/tmp/modwerk-share.sock; O=$HOME/.cache/modwerk-local/ot/q-trials/stretch; F=$O/$1.txt; S=$SCRATCH
D(){ node scripts/device.mjs do "$1" --socket $SH 2>&1 | grep -v "^OCTATRACK" | cut -c1-420; }
{ date +%T; echo "$1: let go at $2 us, $3"; D "late:$2"; D "guard late"; D "$3"; D "guard late health"; } | tee $F
if grep -q "frames stopped" $F; then echo STALLED; zsh $S/capture.sh $1 $B; fi
