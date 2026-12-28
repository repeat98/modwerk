/* Prints the sweep rate fx_phaser_set computes, in Hz, for SPD/SYNC/tempo settings: `host_rate` */
#include <stdio.h>
#include "fx_phaser.h"

int main(void)
{
    struct fx_phaser s;
    fx_phaser_init(&s);
    const int spds[] = { 0, 40, 64, 127 };
    for (int i = 0; i < 4; ++i) {
        fx_phaser_set(&s, 0, spds[i]);
        printf("FREE spd %3d inc %8u  %.5f Hz\n", spds[i], s.inc, s.inc * (double)FX_PHASER_FS / 4294967296.0);
    }
    fx_phaser_set(&s, 8, 127);
    const float bpms[] = { 0, 3.75f, 20, 60, 120, 133, 175, 400, 600, 900 }; /* the track's tempo: 3.75-600 */
    for (int b = 0; b < 10; ++b) {
        fx_phaser_tempo(&s, bpms[b]);
        for (int d = 0; d < 8; ++d) {
            fx_phaser_set(&s, 0, 16 * d + 5);
            double hz = s.inc * (double)FX_PHASER_FS / 4294967296.0;
            double bpm = !(bpms[b] > 0) ? 120 : bpms[b] > 600 ? 600 : bpms[b];
            double want = bpm / 60.0 / (32.0 / (1 << d));
            printf("BEAT bpm %5.1f div %d  %.6f Hz  want %.6f  rel %+.2e\n", bpms[b], d, hz, want, hz / want - 1);
        }
    }
    return 0;
}
