/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "scale_state.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

/* The shared snap's catalogue and tie behavior have their own execution oracle
 * in test_shared_scale.py. Here the stand-in checks this adapter's exact call,
 * including boundary pitches and its unchanged return value. */
static unsigned calls, called_id, called_root;
static int called_pitch;
int modwerk_scale_snap(int pitch, unsigned id, unsigned root)
{
    ++calls; called_pitch = pitch; called_id = id; called_root = root;
    return 1000 + pitch;
}

static uint32_t read_pair(const char *a, const char *b)
{
    struct modwerk_scale_read r;
    uint32_t v = 0xffffffffu;
    modwerk_scale_read_begin(&r);
    assert(modwerk_scale_read_line(&r, a, 0));
    assert(modwerk_scale_read_line(&r, b, 0));
    assert(!modwerk_scale_read_finish(&r, &v));
    return v;
}
int main(void)
{
    struct modwerk_scale_read r, before;
    uint32_t v = 12345;
    char line[40], untouched[40];
    modwerk_scale_read_begin(&r);
    assert(!modwerk_scale_read_finish(&r, &v) && v == 0);
    assert(modwerk_scale_state_legacy(8, 0, 0, 0) == 40); /* PENT.MIN, not new ID8 */
    assert(modwerk_scale_state_legacy(24, 0, 0, 0) == 11); /* LYD.DOM */
    assert(!modwerk_scale_state_legacy(25, 12, 256, 256));
    assert(read_pair("#SEQUENCER_SCALE=8", "#SEQUENCER_ROOT=11") == (40u | 11u << 8));
    assert(read_pair("#SEQUENCER_SCALE=8", "#MODWERK_SCALE=1:8:2:128:1") == 0x01800208u);
    assert(read_pair("#MODWERK_SCALE=1:8:2:128:1", "#SEQUENCER_SCALE=8") == 0x01800208u);

    /* Parse-only is observational even for bad/future records. Unrelated fields
     * such as the synth's glide retain their original owner. */
    before = r;
    assert(modwerk_scale_read_line(&r, "#MODWERK_SCALE=2:1:0:0:0", 1));
    assert(modwerk_scale_read_line(&r, "#SEQUENCER_ROOT=9", 1));
    assert(!modwerk_scale_read_line(&r, "#SYNTH_GLIDE=92", 0));
    assert(!modwerk_scale_read_line(&r, "#MODWERK_SCALES=2", 0));
    assert(!modwerk_scale_read_line(&r, "#MODWERK_SCALE_OTHER=2", 0));
    assert(!memcmp(&r, &before, sizeof r));
    const char *bad[] = {"#MODWERK_SCALE", "#MODWERK_SCALE\r\n", "#MODWERK_SCALE =1:1:0:0:0",
        "#MODWERK_SCALE\t=1:1:0:0:0", "#MODWERK_SCALE:1:1:0:0:0",
        "#MODWERK_SCALE=", "#MODWERK_SCALE=1:53:0:0:0",
        "#MODWERK_SCALE=1:1:12:0:0", "#MODWERK_SCALE=1:1:0:256:0",
        "#MODWERK_SCALE=1:1:0:0:256", "#MODWERK_SCALE=1:1:0:0:0junk",
        "#MODWERK_SCALE=1:1:0:0:-1", "#MODWERK_SCALE=1:1:0:0:",
        "#MODWERK_SCALE=1:4294967297:0:0:0", "#MODWERK_SCALE=1:1:0:0:000000000000256"};
    for (unsigned i = 0; i < sizeof bad / sizeof bad[0]; ++i) {
        modwerk_scale_read_begin(&r); v = 0x12345678u;
        before = r;
        assert(modwerk_scale_read_line(&r, bad[i], 1));
        assert(!memcmp(&r, &before, sizeof r));
        assert(modwerk_scale_read_line(&r, bad[i], 0));
        assert(modwerk_scale_read_finish(&r, &v) == MODWERK_SCALE_READ_BAD && v == 0x12345678u);
        assert(modwerk_scale_read_line(&r, "#MODWERK_SCALE=1:1:0:0:0", 0));
        assert(modwerk_scale_read_finish(&r, &v) && v == 0x12345678u);
    }
    modwerk_scale_read_begin(&r);
    assert(modwerk_scale_read_line(&r, "#MODWERK_SCALE=2:1:0:0:0", 0));
    assert(modwerk_scale_read_finish(&r, &v) == MODWERK_SCALE_READ_FUTURE);
    assert(read_pair("#SEQUENCER_SCALE=4294967297", "#SEQUENCER_ROOT=12") == 0);

    /* Exhaust every individual FOLLOW bit, both sides of the audio/MIDI boundary. */
    for (unsigned t = 0; t < 16; ++t) for (unsigned k = 0; k < 16; ++k)
        assert(modwerk_scale_state_follows(1u | 1u << (16u + k), t) == (t != k));
    assert(!modwerk_scale_state_follows(1, 16));
    assert(modwerk_scale_state_follows(0, 0)); /* SCALE OFF does not change the saved FOLLOW switch */
    assert(!modwerk_scale_state_follows(53, 0));
    assert(!modwerk_scale_state_follows(1u | 12u << 8, 0));

    for (unsigned root = 0; root < 12; ++root) for (unsigned t = 0; t < 16; ++t)
        for (int pitch = 0; pitch <= 127; ++pitch) {
            unsigned before_calls = calls;
            assert(modwerk_scale_state_snap(52u | root << 8, t, pitch) == 1000 + pitch);
            assert(calls == before_calls + 1 && called_pitch == pitch && called_id == 52);
            assert(called_root == (t < 8 ? (root + 4) % 12 : root));
        }
    unsigned before_calls = calls;
    assert(modwerk_scale_state_snap(1, 0, -1) == -1);
    assert(modwerk_scale_state_snap(1, 8, 128) == 128);
    assert(modwerk_scale_state_snap(1, 16, 64) == 64);
    assert(modwerk_scale_state_snap(0, 0, 64) == 64);
    assert(modwerk_scale_state_snap(53, 8, 60) == 60);
    assert(modwerk_scale_state_snap(1u | 12u << 8, 0, 64) == 64);
    for (unsigned t = 0; t < 16; ++t)
        assert(modwerk_scale_state_snap(1u | 1u << (16u + t), t, 64) == 64);
    assert(calls == before_calls);

    /* Each catalogue ID/root and representative distinct masks survives repeated
     * saves without the legacy 24-ID conversion being applied a second time. */
    for (unsigned id = 0; id <= 52; ++id) for (unsigned root = 0; root < 12; ++root)
        for (unsigned mask = 0; mask < 256; ++mask) {
            uint32_t input = id | root << 8 | mask << 16 | (255u - mask) << 24;
            unsigned n = modwerk_scale_state_line(input, line, sizeof line);
            assert(n && n == strlen(line));
            modwerk_scale_read_begin(&r);
            assert(modwerk_scale_read_line(&r, line, 0));
            assert(!modwerk_scale_read_finish(&r, &v) && v == input);
        }
    memset(untouched, 'x', sizeof untouched);
    memcpy(line, untouched, sizeof line);
    assert(!modwerk_scale_state_line(53, line, sizeof line));
    assert(!memcmp(line, untouched, sizeof line));
    unsigned needed = modwerk_scale_state_line(52u | 11u << 8 | 0xffff0000u, line, sizeof line);
    memcpy(line, untouched, sizeof line);
    assert(!modwerk_scale_state_line(52u | 11u << 8 | 0xffff0000u, line, needed));
    assert(!memcmp(line, untouched, sizeof line));
    puts("PASS scale state: migration, version precedence, parse-only/error isolation, FOLLOW, 162816 round trips");
    return 0;
}
