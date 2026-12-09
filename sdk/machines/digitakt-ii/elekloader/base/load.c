// SPDX-License-Identifier: GPL-2.0-or-later
// Every base (base.json's add): the audio load, from the probe in load.s. Each frame interrupt's busy time (DMA timer 0
// ticks) is summed over a window of 750 frames (half a second at 1,500 a second). The window's own length in ticks is
// the measure, so the timer's rate needs no constant: the share is busy ticks over elapsed ticks, in tenths of a
// percent. The link's LOAD reports the last window's share, its dearest frame and the dearest frame since boot, each
// as a share of one frame, then the windows and frames counted (the Model:Cycles' and Analog Rytm's LOAD).
#include <stdint.h>

#define WINDOW 750u                     // frames in a window: 0.5 s

uint32_t mw_load_t0;                    // load.s: this frame's start
uint32_t mw_load_avg, mw_load_wmax, mw_load_peak, mw_load_windows, mw_load_blocks;   // tenths of a percent, counts
static uint32_t sum, count, wmax, start, frame_ticks;

// A frame's busy ticks as tenths of a percent of one frame (0 until the first window has measured a frame). 32-bit:
// busy is held to 4 frames, so busy * 1000 fits while a frame is under a million ticks (a timer under 1.5 GHz).
static uint32_t tenths(uint32_t busy)
{
    if (!frame_ticks)
        return 0;
    if (busy > 4u * frame_ticks)        // a start the probe never saw: not a measure
        busy = 4u * frame_ticks;
    return busy * 1000u / frame_ticks;
}

void mw_load_block(uint32_t busy)
{
    mw_load_blocks++;
    if (count == WINDOW) {              // WINDOW frames, from the first one's start to this one's
        uint32_t elapsed = mw_load_t0 - start;
        if (elapsed >= 1000u * WINDOW) {
            frame_ticks = elapsed / WINDOW;
            mw_load_avg = sum / (elapsed / 1000u);
            mw_load_wmax = tenths(wmax);
            if (mw_load_wmax > mw_load_peak)
                mw_load_peak = mw_load_wmax;
            mw_load_windows++;
        }
        count = 0;
    }
    if (count++ == 0)
        start = mw_load_t0, sum = 0, wmax = 0;
    sum += busy;
    if (busy > wmax)
        wmax = busy;
}
