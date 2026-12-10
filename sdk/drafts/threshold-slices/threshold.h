/* SPDX-License-Identifier: MIT */
#ifndef THRESHOLD_SLICES_H
#define THRESHOLD_SLICES_H
#include <stdint.h>
#define TS_MAX 64u
enum { TS_OK, TS_EMPTY, TS_TOO_MANY, TS_SHORT, TS_FAILED };
/* Two passes over absolute peaks from trim start, each peak the loudest of
 * span frames (the base reads windows; span 1 is one frame each).
 * Pass one keeps the peak. Pass two follows that peak with a short release.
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
    uint32_t starts[TS_MAX];
};
void ts_scan_begin(struct ts_scan *, uint32_t trim_start, uint32_t trim_end,
    uint32_t rate, uint32_t percent, uint32_t gap_ms);
/* Same scan, starting at pass two with a peak already measured for this channel. */
void ts_scan_begin_peak(struct ts_scan *, uint32_t trim_start, uint32_t trim_end,
    uint32_t rate, uint32_t percent, uint32_t gap_ms, uint32_t known_peak);
/* peaks[i] covers frames `at + i*span` to the next window or the trim end.
 * A start lands on its window's first frame. `at` must be the cursor.
 * Returns 1 when the scan has finished. A zero count does nothing until the
 * cursor is at the end. */
unsigned ts_scan_feed(struct ts_scan *, uint32_t at, const int32_t *peaks, uint32_t count, uint32_t span);
#endif
