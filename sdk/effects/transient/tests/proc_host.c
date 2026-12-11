/* Host driver: interleaved float32 stereo on stdin -> fx_transient in 32-frame blocks -> stdout.
 * Arguments: index=value pairs for fx_transient_set (applied after init). The final state goes
 * to stderr as "state pk f s h". */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "fx_transient.h"

int main(int argc, char **argv)
{
    struct fx_transient st;
    fx_transient_init(&st);
    for (int a = 1; a < argc; ++a) {
        int idx, val;
        if (sscanf(argv[a], "%d=%d", &idx, &val) == 2)
            fx_transient_set(&st, idx, val);
    }
    float in[64], bus[64];
    for (;;) {
        size_t n = fread(in, 2 * sizeof(float), 32, stdin);
        if (n == 0)
            break;
        memset(bus, 0, sizeof bus);
        for (size_t i = 0; i < n; ++i) {
            bus[i] = in[2 * i];
            bus[32 + i] = in[2 * i + 1];
        }
        fx_transient(bus, &st);
        for (size_t i = 0; i < n; ++i) {
            in[2 * i] = bus[i];
            in[2 * i + 1] = bus[32 + i];
        }
        fwrite(in, 2 * sizeof(float), n, stdout);
        if (n < 32)
            break;
    }
    fprintf(stderr, "state %a %a %a %a\n", st.pk2, st.f, st.s, st.h);
    return 0;
}
