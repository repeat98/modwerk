/* selsim: fx_fet76 on the vectors of vectors.h; every output word printed in hex, a case after its "case" line. */
#include <stdio.h>
#include <stdint.h>
#include "fx_fet76.h"
#include "vectors.h"

static union { float f[2 * FX_FET76_FRAMES]; unsigned int u[2 * FX_FET76_FRAMES]; } bus;
static struct fx_fet76 st;

static void hex(unsigned int w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4) putchar(D[(w >> s) & 15u]);
}

int test_main(void)
{
    for (int c = 0; c < NCASES; ++c) {
        fx_fet76_init(&st, (const int32_t *)KN[c]);
        printf("case %d\n", c);
        for (int b = 0; b < NB[c]; ++b) {
            for (int i = 0; i < 2 * FX_FET76_FRAMES; ++i) bus.u[i] = IN[c][2 * FX_FET76_FRAMES * b + i];
            fx_fet76(bus.f, &st, (const int32_t *)KN[c] + 16 * b);
            for (int i = 0; i < 2 * FX_FET76_FRAMES; ++i) {
                hex(bus.u[i]);
                putchar(i % 8 == 7 ? '\n' : ' ');
            }
        }
    }
    printf("end\n");
    return 0;
}
