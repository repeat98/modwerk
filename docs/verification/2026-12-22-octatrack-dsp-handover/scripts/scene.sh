# Same scene on any base, unsaved: the loop on Static slots 1-8, C04 used as a scratch pattern: trigs, a slide and pitch/rate locks. zsh. Run from q-fmcx.
S=$SCRATCH
D(){ node scripts/device.mjs do "$1" --socket /tmp/modwerk-share.sock 2>&1 | tail -${2:-1} | cut -c1-400; }
D "STOP w300 NO w250 NO w250 BANK w400 TRIG3 w400 TRIG3 w1300 T1 w200 FUNC+SRC w500 png:$S/sc0.png RIGHT w500 YES w900 png:$S/sc1.png DOWN w300 YES w900 png:$S/sc2.png DOWN w300 YES w2500 png:$S/sc3.png"
for t in 2 3 4 5 6 7 8; do D "NO w250 NO w250 NO w250 T$t w200 FUNC+SRC w500 RIGHT w500 YES w1800" >/dev/null; done
D "NO w300 NO w300 NO w300 mem:0x46c90a78:352"
