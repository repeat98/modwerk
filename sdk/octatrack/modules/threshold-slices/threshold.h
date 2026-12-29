/* SPDX-License-Identifier: MIT */
#ifndef THRESHOLD_SLICES_H
#define THRESHOLD_SLICES_H
#include <stdint.h>
#define TS_MAX 64u
#define TS_HITS 256u /* hits remembered while the peak is still being found */
#define TS_FLOOR 10u /* percent: the lowest threshold the remembered hits answer at first */
enum { TS_OK, TS_EMPTY, TS_TOO_MANY, TS_SHORT, TS_FAILED };
/* One pass over absolute peaks from trim start, each peak the loudest of
 * span frames (the base reads windows; span 1 is one frame each). It keeps
 * the peak and remembers every hit that could still pass, then applies the
 * threshold and the gap. When over TS_HITS could pass, the quietest go and
 * floor_percent rises: a threshold under it takes a second pass (phase 1)
 * that applies the threshold as it reads, unless the hits left refuse already.
 * The envelope follows the peaks with a short release.
 * A hit is a rise of the envelope after it has fallen to half of the last
 * hit's top; it lands on its steepest step, a fixed pad early, and counts
 * when its top is half again the dip before it and passes
 * peak * percent / 100. Only that last test reads the threshold, so a
 * lower threshold never finds fewer hits. Starts hold off
 * for the longer of 64 frames and the gap. The first start is the trim
 * start. A 65th hit refuses. */
struct ts_scan {
    uint32_t trim_start, trim_end, rate, percent, gap_ms, pad, minimum, level, peak;
    uint32_t phase, cursor, count, status, armed, envelope, top, floor, onset, jump;
    uint32_t measured, floor_percent, hits;
    uint32_t starts[TS_MAX], hit_frame[TS_HITS], hit_top[TS_HITS];
};
void ts_scan_begin(struct ts_scan *, uint32_t trim_start, uint32_t trim_end,
    uint32_t rate, uint32_t percent, uint32_t gap_ms);
/* Another threshold and gap for the same audio. During the first pass it only
 * changes what the end applies; afterwards it answers at once, or starts the
 * second pass. Returns 0 when nothing was measured: begin again. */
unsigned ts_scan_choose(struct ts_scan *, uint32_t percent, uint32_t gap_ms);
/* peaks[i] covers frames `at + i*span` to the next window or the trim end.
 * A start lands on its window's first frame. `at` must be the cursor.
 * Returns 1 when the scan has finished. A zero count does nothing until the
 * cursor is at the end. */
unsigned ts_scan_feed(struct ts_scan *, uint32_t at, const int32_t *peaks, uint32_t count, uint32_t span);
#endif
