# capture.sh TAG BUILD: after a stall, read-only evidence first. zsh, from q-base11
O=$HOME/.cache/modwerk-local/ot/q-trials/stretch/$1; mkdir -p $O; SH=/tmp/modwerk-share.sock
R(){ node scripts/device.mjs do "$1" --socket $SH > $O/$2 2>&1; }
R stall stall.txt; R diaglog diaglog.txt; R health health.txt; R late late.txt
for s in mw_late_ring mw_late_waits; do a=$(python3 -c "import json;print(hex(json.load(open('$2/symbols.json'))['$s']))"); R "mem:$a:64" $s.txt; done
tail -n 25 $O/stall.txt | cut -c1-300; tail -4 $O/health.txt | cut -c1-300; tail -2 $O/late.txt; cat $O/mw_late_ring.txt | tail -1
