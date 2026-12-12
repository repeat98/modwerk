/* SPDX-License-Identifier: MIT
 *
 * Host test for digistring_voice_gate: a voice fades only once the AMP
 * envelope is in phase 0 with a quiet level, whatever the gate says.
 *   cc -Wall tests/gate_test.c -o /tmp/gate_test && /tmp/gate_test
 * (run from the module folder)
 */
#include <assert.h>
#include <stdio.h>
/* Mach-O rejects ELF section names; the host test does not need them. */
#ifdef __APPLE__
#define section(name) used
#endif
#include "../src/karplus.c"

static struct ks_voice v;

static void start(void)
{
    v.active = 1;
    v.held = 0;
    v.quiet_blocks = 0;
    v.fade_left = 0;
}

/* Run n blocks with the same readings; true when the voice started fading. */
static int fades_after(int n, int32_t gate, int32_t phase, int32_t level)
{
    int i;
    for (i = 0; i < n; ++i) digistring_voice_gate(&v, gate, phase, level);
    return v.fade_left != 0;
}

int main(void)
{
    /* Released gate (FILTER SUS 0, REL 0) but the AMP still decaying loud:
     * the tail rings on. This was the bug. */
    start();
    assert(!fades_after(100, 0, 0, 1 << 28));
    assert(!v.held);

    /* AMP in attack or hold: never quiet, even at level 0. */
    start();
    assert(!fades_after(100, 0, 2, 0));
    assert(!fades_after(100, 0, 1, 0));

    /* AMP decayed to near silence: fades after 32 blocks, not before. */
    start();
    assert(!fades_after(31, 0, 0, 1 << 10));
    assert(fades_after(1, 0, 0, 1 << 10));

    /* A negative level counts by its magnitude. */
    start();
    assert(!fades_after(100, 0, 0, -(1 << 28)));
    start();
    assert(fades_after(32, 0, 0, -(1 << 10)));

    /* Held gate (BOW) with the AMP quiet: held, and still fades. */
    start();
    assert(fades_after(32, 1, 0, 0));
    assert(v.held);

    /* A loud block restarts the count. */
    start();
    fades_after(31, 0, 0, 0);
    fades_after(1, 0, 0, 1 << 28);
    assert(!fades_after(31, 0, 0, 0));

    /* An inactive voice is left alone. */
    start();
    v.active = 0;
    assert(!fades_after(100, 1, 0, 0));
    assert(!v.held);

    puts("gate_test: ok");
    return 0;
}
