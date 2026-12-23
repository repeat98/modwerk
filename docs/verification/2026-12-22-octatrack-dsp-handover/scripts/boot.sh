# boot.sh DIR: RAM-boot a twin and wait for its identity. zsh from q-fmcx
SH=/tmp/modwerk-share.sock; id=$(python3 -c "import json,sys;d=json.load(open('$1/base.json'));print(d.get('identity') or d.get('base') or d.get('id') or '')" 2>/dev/null); s=$SECONDS
(node scripts/device.mjs boot $1 --chunk 4096 --socket $SH > $SCRATCH/boot.txt 2>&1; echo "exit $?" >> $SCRATCH/boot.txt) &
want=""; while [ $((SECONDS-s)) -lt 100 ]; do sleep 2; [ -z "$want" ] && want=$(grep -oE "armed: the unit restarts into [0-9a-f]{16}" $SCRATCH/boot.txt | grep -oE "[0-9a-f]{16}$"); [ -n "$want" ] || continue; r=$(node scripts/device.mjs do inventory --socket $SH 2>&1 | head -1 | cut -c1-90); case "$r" in *$want*) break;; esac; done; echo "$r after $((SECONDS-s))s"; tail -2 $SCRATCH/boot.txt | cut -c1-200
sleep 27 # the base holds the panel for 25 s after a RAM boot
