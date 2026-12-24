/* SPDX-License-Identifier: MIT
 *
 * BoomKick bench renderer: the module's own engine (src/boomkick.c), run on
 * the Mac, written as a 16-bit 48 kHz mono WAV to stdout.
 *
 * usage: render NOTE PNCH TONE TGHT DCAY SWEP SWTM CLIK VEL LEN_MS
 *   NOTE is the played note in semitones from C4 (0 = untransposed, the
 *   drum's 50 Hz); the other controls are the SRC page's values.
 * The level is the Digitakt's: the engine's sample >> 1 at the source, as
 * src/digitakt.c writes it, so what clips here clips there.
 */
#include <stdio.h>
#include <stdlib.h>
#include "boomkick.h"

#define SR 48000u
#define BLOCK 32u
#define BK_BASE_Q7 4013 /* 50 Hz, as src/digitakt.c */

static void put32(uint32_t v) { putchar(v); putchar(v >> 8); putchar(v >> 16); putchar(v >> 24); }
static void put16(uint32_t v) { putchar(v); putchar(v >> 8); }

static uint8_t u7(const char *s)
{
    int v = atoi(s);
    return (uint8_t)(v < 0 ? 0 : v > 127 ? 127 : v);
}

int main(int argc, char **argv)
{
    struct bk_voice v;
    struct bk_params p;
    uint32_t frames, i;
    int32_t block[BLOCK];
    int ms;
    if (argc != 11) {
        fprintf(stderr, "usage: render NOTE PNCH TONE TGHT DCAY SWEP SWTM CLIK VEL LEN_MS\n");
        return 2;
    }
    p.pitch_q7 = BK_BASE_Q7 + (atoi(argv[1]) << 7);
    p.punch = u7(argv[2]);
    p.tone = u7(argv[3]);
    p.tight = u7(argv[4]);
    p.decay = u7(argv[5]);
    p.sweep = u7(argv[6]);
    p.sweep_ms = u7(argv[7]);
    p.click = u7(argv[8]);
    p.velocity = u7(argv[9]);
    ms = atoi(argv[10]);
    if (ms < 50) ms = 50;
    if (ms > 4000) ms = 4000;
    frames = (SR / 1000u) * (uint32_t)ms / BLOCK * BLOCK;

    fwrite("RIFF", 1, 4, stdout); put32(36 + frames * 2); fwrite("WAVEfmt ", 1, 8, stdout);
    put32(16); put16(1); put16(1); put32(SR); put32(SR * 2); put16(2); put16(16);
    fwrite("data", 1, 4, stdout); put32(frames * 2);

    bk_init(&v);
    bk_set(&v, &p);
    bk_trigger(&v, p.velocity);
    for (i = 0; i < frames; i += BLOCK) {
        uint32_t j;
        bk_set(&v, &p); /* as the Digitakt does every block while it sounds */
        bk_render(&v, block, BLOCK);
        for (j = 0; j < BLOCK; ++j) {
            int32_t s = block[j] >> 1;
            if (s > 32767) s = 32767;
            if (s < -32768) s = -32768;
            put16((uint16_t)(int16_t)s);
        }
    }
    return 0;
}
