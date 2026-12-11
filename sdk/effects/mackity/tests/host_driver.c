/* Host run of fx_mackity over tv.h's cases: writes DIR/NAME.in and DIR/NAME.out (float32, 64 a block:
 * 32 left then 32 right, as the bus) for compare.py.
 *   host_driver DIR [sim] [ftz]
 * sim: the shorter block counts the selsim run uses; ftz: flush denormals like the SHARC. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <xmmintrin.h>
#include <pmmintrin.h>
#include "../fx_mackity.h"
#include "tv.h"

int main(int argc, char **argv)
{
    if (argc < 2)
        return 2;
    int sim = 0;
    for (int a = 2; a < argc; ++a) {
        if (!strcmp(argv[a], "sim"))
            sim = 1;
        if (!strcmp(argv[a], "ftz")) {
            _MM_SET_FLUSH_ZERO_MODE(_MM_FLUSH_ZERO_ON);
            _MM_SET_DENORMALS_ZERO_MODE(_MM_DENORMALS_ZERO_ON);
        }
    }
    for (int k = 0; k < TV_NCASES; ++k) {
        const struct tv_case *c = &tv_cases[k];
        char path[512];
        snprintf(path, sizeof path, "%s/%s.in", argv[1], c->name);
        FILE *fi = fopen(path, "wb");
        snprintf(path, sizeof path, "%s/%s.out", argv[1], c->name);
        FILE *fo = fopen(path, "wb");
        if (!fi || !fo)
            return 1;
        struct fx_mackity s;
        struct tv_gen gl, gr;
        float bus[2 * TV_FRAMES];
        fx_mackity_init(&s);
        tv_gen_init(&gl, &c->l);
        tv_gen_init(&gr, &c->r);
        int blocks = sim ? c->blocks_sim : c->blocks_host;
        for (int b = 0; b < blocks; ++b) {
            for (int j = 0; j < 4 && c->knobs[j].block >= 0; ++j)
                if (c->knobs[j].block == b) {
                    fx_mackity_set(&s, 0, c->knobs[j].trim);
                    fx_mackity_set(&s, 1, c->knobs[j].pad);
                }
            tv_block(&gl, &gr, c, bus);
            fwrite(bus, sizeof bus, 1, fi);
            fx_mackity(bus, &s);
            fwrite(bus, sizeof bus, 1, fo);
        }
        fclose(fi);
        fclose(fo);
    }
    return 0;
}
