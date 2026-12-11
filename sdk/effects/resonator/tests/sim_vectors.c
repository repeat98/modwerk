/* selsim: fx_resonator on the vectors of vectors.h; every output word printed in hex, a case a line block. Output
 * through putchar (sdk/effects/tests/selsim_putchar.c under selsim), as sdk/tests/test_effects.py runs a program. */
#include <stdint.h>
#include "fx_resonator.h"
#include "vectors.h"

static union { float f[2 * FX_RESONATOR_FRAMES]; uint32_t u[2 * FX_RESONATOR_FRAMES]; } bus;
static struct fx_resonator st;
static int32_t row[16];

int putchar(int c);

static void text(const char *t)
{
    while (*t) putchar(*t++);
}

static void hex(uint32_t w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4) putchar(D[(w >> s) & 15u]);
}

int main(void)
{
    char *p = (char *)&st;
    for (unsigned int i = 0; i < sizeof st; ++i) p[i] = 0x5a;     /* as the host driver: init must clear it */
    for (int c = 0; c < NCASES; ++c) {
        for (int i = 0; i < 16; ++i) row[i] = KN[c][i];
        fx_resonator_init(&st, row);
        text("case ");
        hex((uint32_t)c);
        putchar('\n');
        for (int b = 0; b < NB[c]; ++b) {
            for (int i = 0; i < 16; ++i) row[i] = KN[c][16 * b + i];
            for (int i = 0; i < 2 * FX_RESONATOR_FRAMES; ++i) bus.u[i] = IN[c][2 * FX_RESONATOR_FRAMES * b + i];
            fx_resonator(bus.f, &st, row);
            for (int i = 0; i < 2 * FX_RESONATOR_FRAMES; ++i) {
                hex(bus.u[i]);
                putchar(i % 8 == 7 ? '\n' : ' ');
            }
        }
    }
    text("end\n");
    return 0;
}
