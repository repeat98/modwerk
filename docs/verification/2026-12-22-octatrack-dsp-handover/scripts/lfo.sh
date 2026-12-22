for t in 1 2 3 4; do node scripts/device.mjs do "T$t w200 LFO w250 encA+30 w80 encD+40 w80 encE+20 w150" --socket /tmp/modwerk-share.sock >/dev/null; done
