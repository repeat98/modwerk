/* Host driver for fx_phaser: runs a stereo file through it block by block.
 *
 *   host_run IN.f32 OUT.f32 SCHED.txt N
 *
 * IN and OUT hold N left floats then N right floats (N a multiple of 32). SCHED has lines `BLOCK INDEX VALUE`
 * (fx_phaser_set before that block), `BLOCK T BPM` (fx_phaser_tempo) or `BLOCK I INC` (writes the phase step
 * itself, after that block's sets: diag.py gives the C the reference's own rate word with it). FTZ=1 in the environment flushes denormals
 * to zero, as the SHARC does.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <xmmintrin.h>
#include "fx_phaser.h"

struct ev { int blk, idx; double val; };

int main(int argc, char **argv)
{
    if (argc != 5) { fprintf(stderr, "usage: host_run IN OUT SCHED N\n"); return 2; }
    const char *ftz = getenv("FTZ");
    if (ftz && *ftz == '1')
        _mm_setcsr(_mm_getcsr() | 0x8040);   /* FTZ | DAZ */
    long n = atol(argv[4]);
    float *in = malloc(sizeof(float) * 2 * n), *out = malloc(sizeof(float) * 2 * n);
    FILE *f = fopen(argv[1], "rb");
    if (!f || fread(in, sizeof(float), 2 * n, f) != (size_t)(2 * n)) { fprintf(stderr, "read %s\n", argv[1]); return 1; }
    fclose(f);
    struct ev evs[4096];
    int ne = 0;
    f = fopen(argv[3], "r");
    char t[32];
    while (f && ne < 4096 && fscanf(f, "%d %31s %lf", &evs[ne].blk, t, &evs[ne].val) == 3) {
        evs[ne].idx = t[0] == 'T' ? -1 : t[0] == 'I' ? -2 : atoi(t);
        ++ne;
    }
    if (f) fclose(f);
    struct fx_phaser s;
    fx_phaser_init(&s);
    float bus[64];
    for (long b = 0; b < n / FX_PHASER_FRAMES; ++b) {
        for (int e = 0; e < ne; ++e)
            if (evs[e].blk == b) {
                if (evs[e].idx == -1) fx_phaser_tempo(&s, (float)evs[e].val);
                else if (evs[e].idx >= 0) fx_phaser_set(&s, evs[e].idx, (int)evs[e].val);
            }
        for (int e = 0; e < ne; ++e)
            if (evs[e].blk == b && evs[e].idx == -2)
                s.inc = (uint32_t)evs[e].val;
        memcpy(bus, in + b * 32, 32 * sizeof(float));
        memcpy(bus + 32, in + n + b * 32, 32 * sizeof(float));
        fx_phaser(bus, &s);
        memcpy(out + b * 32, bus, 32 * sizeof(float));
        memcpy(out + n + b * 32, bus + 32, 32 * sizeof(float));
    }
    f = fopen(argv[2], "wb");
    fwrite(out, sizeof(float), 2 * n, f);
    fclose(f);
    fprintf(stderr, "sizeof(struct fx_phaser)=%zu\n", sizeof(struct fx_phaser));
    return 0;
}
