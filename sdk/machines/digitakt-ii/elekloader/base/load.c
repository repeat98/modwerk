// SPDX-License-Identifier: GPL-2.0-or-later
// Every base (base.json's add): the audio load, from the probe in load.s. Each frame interrupt's busy time (DMA timer 0
// ticks) is summed over a window of 750 frames (half a second at 1,500 a second). The window's own length in ticks is
// the measure, so the timer's rate needs no constant: the share is busy ticks over elapsed ticks, in tenths of a
// percent. The link's LOAD reports the last window's share, its dearest frame and the dearest frame since boot, each
// as a share of one frame, then the windows and frames counted (the Model:Cycles' and Analog Rytm's LOAD).
//
// The sound chip measures itself: its block handler reads the SHARC's cycle counter at its start and before its end
// and puts the difference, halves swapped, in the first word of the reply it sends back, so the ColdFire reads it as
// one big-endian word in cycles. One block is 32 samples at 48 kHz, 666,667 cycles of the 1 GHz core. Over the same
// windows the base keeps the average and dearest block in cycles and the dearest since boot, plus the last word read
// and how many blocks of the last window gave a measure; the site turns cycles into a share. A word of 0 or over four
// blocks is not a measure (the sound chip starting, or a reply that never came) and is left out.
#include <stdint.h>

#define WINDOW 750u                     // frames in a window: 0.5 s
#define DSP_MOST (4u * 666667u)         // four blocks' cycles: more is not a measure

uint32_t mw_load_t0;                    // load.s: this frame's start
uint32_t mw_load_dsp;                   // load.s: the first word of the sound chip's last reply
uint32_t mw_load_avg, mw_load_wmax, mw_load_peak, mw_load_windows, mw_load_blocks;   // tenths of a percent, counts
uint32_t mw_dsp_avg, mw_dsp_wmax, mw_dsp_peak, mw_dsp_measured;                     // cycles, a count
static uint32_t sum, count, wmax, start, frame_ticks;
static uint32_t dsp_sum, dsp_count, dsp_wmax;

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
    uint32_t dsp = mw_load_dsp;

    mw_load_blocks++;
    if (count == WINDOW) {              // WINDOW frames, from the first one's start to this one's
        uint32_t elapsed = mw_load_t0 - start;
        if (elapsed >= 1000u * WINDOW) {
            frame_ticks = elapsed / WINDOW;
            mw_load_avg = sum / (elapsed / 1000u);
            mw_load_wmax = tenths(wmax);
            if (mw_load_wmax > mw_load_peak)
                mw_load_peak = mw_load_wmax;
            mw_dsp_avg = dsp_count ? dsp_sum / dsp_count : 0;   // 750 blocks of at most DSP_MOST fit 32 bits
            mw_dsp_wmax = dsp_wmax;
            mw_dsp_measured = dsp_count;
            if (dsp_wmax > mw_dsp_peak)
                mw_dsp_peak = dsp_wmax;
            mw_load_windows++;
        }
        count = 0;
    }
    if (count++ == 0)
        start = mw_load_t0, sum = 0, wmax = 0, dsp_sum = 0, dsp_count = 0, dsp_wmax = 0;
    sum += busy;
    if (busy > wmax)
        wmax = busy;
    if (dsp && dsp <= DSP_MOST) {
        dsp_sum += dsp;
        dsp_count++;
        if (dsp > dsp_wmax)
            dsp_wmax = dsp;
    }
}
