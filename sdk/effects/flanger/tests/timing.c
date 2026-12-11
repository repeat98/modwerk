/* Prints the 48 kHz build's timing next to the Octatrack's (the README's figures). */
#include <stdio.h>
#include "fx_flanger.h"

static struct fx_flanger s;

int main(void)
{
    fx_flanger_init(&s);
    printf("FS %d, sizeof(struct fx_flanger) %zu\n", FX_FLANGER_FS, sizeof s);
    int spd[] = { 0, 40, 64, 127 };
    for (int i = 0; i < 4; ++i) {
        fx_flanger_set(&s, 0, spd[i]);
        printf("SPD %3d: %.4f Hz\n", spd[i], s.inc * (double)FX_FLANGER_FS / 4294967296.0);
    }
    const char *lab[] = { "FREE", "8BAR", "4BAR", "2BAR", "1BAR", "1/2", "1/4", "1/8", "1/16" };
    for (int z = 1; z < 9; ++z) {
        fx_flanger_set(&s, 6, (z * 128 + 8) / 9);
        printf("SYNC %-4s (value %3d) at 120 BPM: %.5f Hz (sync %d)\n", lab[z], (z * 128 + 8) / 9,
               s.inc * (double)FX_FLANGER_FS / 4294967296.0, s.sync);
    }
    for (int v = 0; v < 128; ++v) {
        fx_flanger_set(&s, 6, v);
        if (v == 0 || s.sync != ((v - 1) * 9 >> 7)) printf("  SYNC zone %d starts at value %d\n", s.sync, v);
    }
    fx_flanger_set(&s, 1, 127);
    fx_flanger_set(&s, 3, 127);
    printf("DEP 127: depth +-%.2f samples = %.3f ms; DEP 64: ", s.dep_t * 0.25, s.dep_t * 0.25 * 1000.0 / FX_FLANGER_FS);
    fx_flanger_set(&s, 1, 64);
    printf("%.3f ms\n", s.dep_t * 0.25 * 1000.0 / FX_FLANGER_FS);
    printf("MAN 127: %.2f samples = %.3f ms past the reference\n", s.man_t, s.man_t * 1000.0 / FX_FLANGER_FS);
    fx_flanger_set(&s, 2, 0);
    printf("FB 0: %.4f, ", s.fb_t);
    fx_flanger_set(&s, 2, 64);
    printf("FB 64: %.4f, ", s.fb_t);
    fx_flanger_set(&s, 2, 127);
    printf("FB 127: %.4f\n", s.fb_t);
    fx_flanger_set(&s, 4, 127);
    printf("MIX 127: h %.6f; glide %.7f a sample (time constant %.3f ms)\n", s.h_t, s.glide,
           1000.0 / (s.glide * FX_FLANGER_FS));
    return 0;
}
