/* fx_tuned_comb on the cases of vectors.h, in selsim (test_main, under xtest's main) and on the host
 * (-DHOST_MAIN). selsim times its UART as the board's, so printing every word of 776 blocks would take hours:
 * each block prints an FNV-1a hash of its 64 output words' bits, and the first and last block of each case
 * print every word in hex as well. */
#include <stdio.h>
#include <stdint.h>
#include "fx_tuned_comb.h"
#include "vectors.h"

static union { float f[2 * FX_TUNED_COMB_FRAMES]; unsigned int u[2 * FX_TUNED_COMB_FRAMES]; } bus;
static struct fx_tuned_comb st;
static int32_t prow[16];

static void hex(unsigned int w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4)
        putchar(D[(w >> s) & 15u]);
}

int test_main(void)
{
    unsigned int all = 2166136261u;
    for (int c = 0; c < NCASES; ++c) {
        fx_tuned_comb_init(&st, 0);
        printf("case %d\n", c);
        for (int b = 0; b < NB[c]; ++b) {
            for (int i = 0; i < 16; ++i)
                prow[i] = PR[c][16 * b + i];
            const int32_t *p = (FL[c][b] & 2) ? 0 : prow;
            if (FL[c][b] & 1)
                fx_tuned_comb_init(&st, p);
            for (int i = 0; i < 2 * FX_TUNED_COMB_FRAMES; ++i)
                bus.u[i] = IN[c][2 * FX_TUNED_COMB_FRAMES * b + i];
            fx_tuned_comb(bus.f, &st, p);
            unsigned int h = 2166136261u;
            /* a NaN's payload is the chip's own (the SHARC writes all ones): every NaN reads as 0x7fc00000 */
            for (int i = 0; i < 2 * FX_TUNED_COMB_FRAMES; ++i)
                if ((bus.u[i] & 0x7f800000u) == 0x7f800000u && (bus.u[i] & 0x007fffffu))
                    bus.u[i] = 0x7fc00000u;
            for (int i = 0; i < 2 * FX_TUNED_COMB_FRAMES; ++i) {
                h = (h ^ bus.u[i]) * 16777619u;
                all = (all ^ bus.u[i]) * 16777619u;
            }
            hex(h);
            putchar(b % 8 == 7 ? '\n' : ' ');
            if (b == 0 || b == NB[c] - 1) {
                putchar('\n');
                for (int i = 0; i < 2 * FX_TUNED_COMB_FRAMES; ++i) {
                    hex(bus.u[i]);
                    putchar(i % 8 == 7 ? '\n' : ' ');
                }
            }
        }
        putchar('\n');
    }
    printf("end ");
    hex(all);
    printf(" sizeof %d\n", (int)sizeof st);
    return 0;
}

#ifdef HOST_MAIN
int main(void)
{
    return test_main();
}
#endif
