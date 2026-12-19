// SPDX-License-Identifier: GPL-2.0-or-later
// The Digitakt II base's load (base/load.c) on the host: frames fed as load.s feeds them (a start time and the sound
// chip's last reply word, then the frame's busy ticks), checked window by window.
#include <stdint.h>
#include <stdio.h>

#include "../machines/digitakt-ii/elekloader/base/load.c"

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

#define TICKS 1000u                     // one frame's ticks on this host timer

static uint32_t now;

static void frame(uint32_t busy, uint32_t dsp)
{
    mw_load_t0 = now;
    mw_load_dsp = dsp;
    mw_load_block(busy);
    now += TICKS;
}

int main(void)
{
    // Before the sound chip answers (0) nothing is measured, and no window has closed.
    for (unsigned i = 0; i < WINDOW; ++i)
        frame(300, 0);
    CHECK(mw_load_windows == 0 && mw_dsp_avg == 0 && mw_dsp_measured == 0);

    // The first window closes with the next frame: every word 0, so the sound chip reads nothing measured.
    frame(300, 200000);
    CHECK(mw_load_windows == 1 && mw_load_avg == 300 && mw_dsp_measured == 0 && mw_dsp_avg == 0 && mw_dsp_peak == 0);

    // A window of 200,000 cycles a block with one block at 400,000 and two words that are not a measure.
    for (unsigned i = 1; i < WINDOW; ++i)
        frame(300, i == 100 ? 400000u : i == 200 ? 0u : i == 300 ? 4u * 666667u + 1u : 200000u);
    frame(300, 210000);                 // closes it
    CHECK(mw_load_windows == 2);
    CHECK(mw_dsp_measured == WINDOW - 2);
    CHECK(mw_dsp_wmax == 400000 && mw_dsp_peak == 400000);
    CHECK(mw_dsp_avg == (200000u * (WINDOW - 3) + 400000u) / (WINDOW - 2));

    // A quieter window: its own figures, the peak since boot kept.
    for (unsigned i = 1; i < WINDOW; ++i)
        frame(300, 210000);
    frame(300, 210000);
    CHECK(mw_load_windows == 3 && mw_dsp_avg == 210000 && mw_dsp_wmax == 210000 && mw_dsp_peak == 400000);
    CHECK(mw_dsp_measured == WINDOW && mw_load_dsp == 210000);

    // A window of four whole blocks a frame (after the frame that closed the last one) still sums in 32 bits.
    for (unsigned i = 1; i < WINDOW; ++i)
        frame(300, 4u * 666667u);
    frame(300, 4u * 666667u);
    CHECK(mw_load_windows == 4 && mw_dsp_avg == (210000u + (WINDOW - 1) * 4u * 666667u) / WINDOW);
    CHECK(mw_dsp_wmax == 4u * 666667u && mw_dsp_peak == 4u * 666667u && mw_dsp_measured == WINDOW);

    if (!failed)
        puts("ok");
    return failed;
}
