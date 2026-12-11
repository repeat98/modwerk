/* Host driver: host_run IN.f32 EVENTS OUT.f32
 * IN: interleaved stereo float frames. EVENTS: lines "BLOCK INDEX VALUE" (fx_flanger_set before that
 * 32-frame block) or "BLOCK -1 BPM" (fx_flanger_tempo). Writes interleaved output frames. */
#include <stdio.h>
#include <stdlib.h>
#include "fx_flanger.h"

static struct fx_flanger st;

int main(int argc, char **argv)
{
    if (argc != 4) return 2;
    FILE *fi = fopen(argv[1], "rb"), *fe = fopen(argv[2], "r"), *fo = fopen(argv[3], "wb");
    if (!fi || !fe || !fo) return 2;
    fseek(fi, 0, SEEK_END);
    long n = ftell(fi) / 8;
    fseek(fi, 0, SEEK_SET);
    float *x = malloc(n * 8);
    if (fread(x, 8, n, fi) != (size_t)n) return 2;
    int eb, ei; double ev;
    int have = fscanf(fe, "%d %d %lf", &eb, &ei, &ev) == 3;
    fx_flanger_init(&st);
    float bus[64];
    for (long b = 0; b * 32 + 32 <= n; ++b) {
        while (have && eb <= b) {
            if (ei < 0) fx_flanger_tempo(&st, (float)ev);
            else fx_flanger_set(&st, ei, (int)ev);
            have = fscanf(fe, "%d %d %lf", &eb, &ei, &ev) == 3;
        }
        if (b == 0 && getenv("FX_SNAP")) {   /* test hook: start the glides at their targets */
            st.dep = st.dep_t; st.man = st.man_t; st.fb = st.fb_t; st.h = st.h_t; st.hm = st.hm_t;
        }
        for (int i = 0; i < 32; ++i) { bus[i] = x[2 * (b * 32 + i)]; bus[32 + i] = x[2 * (b * 32 + i) + 1]; }
        fx_flanger(bus, &st);
        for (int i = 0; i < 32; ++i) { x[2 * (b * 32 + i)] = bus[i]; x[2 * (b * 32 + i) + 1] = bus[32 + i]; }
    }
    fwrite(x, 8, n, fo);
    fclose(fo);
    printf("sizeof %zu D0-ish inc %u\n", sizeof st, st.inc);
    return 0;
}
