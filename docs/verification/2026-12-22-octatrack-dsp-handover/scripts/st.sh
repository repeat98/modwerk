# st.sh TAG BUILD STEP: the pattern playing, one stretch run; evidence at once if the frames stop. zsh, from q-base11
SH=/tmp/modwerk-share.sock; O=$HOME/.cache/modwerk-local/ot/q-trials/stretch; mkdir -p $O
D(){ node scripts/device.mjs do "$1" --socket $SH 2>&1 | grep -v "^OCTATRACK" | cut -c1-420; }
{ date +%T; echo "$1 $3 on $2"; node $SCRATCH/parthash.mjs | head -1
D "STOP w500 PATTERN+TRIG4 w1200 PLAY w2500 guard late" ; D "w4000 guard late health"; } | tee $O/$1.txt
D "$3" | tee -a $O/$1.txt
if grep -q "frames stopped" $O/$1.txt; then echo STALLED; zsh $SCRATCH/capture.sh $1 $2
else D "guard late health" | tee -a $O/$1.txt; D "STOP w300" ; fi
