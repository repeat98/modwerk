/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "dt2-src.h"
#include <mk2/machines.h>

#include <assert.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

int main(void)
{
    const struct dt2_machine_knob knobs[DT2_MACHINE_KNOBS] = GRANELLO_DT2_SRC_KNOBS;
    assert(!knobs[0].name && strcmp(knobs[1].label, "SIZE") == 0 && strcmp(knobs[2].label, "POS") == 0);
    assert(!knobs[1].values && !knobs[2].values);

    int16_t frame[GRANELLO_DT2_TRACKS * GRANELLO_DT2_FRAME_STRIDE] = {0};
    int16_t *last = frame + (GRANELLO_DT2_TRACKS - 1) * GRANELLO_DT2_FRAME_STRIDE;
    last[GRANELLO_DT2_SIZE_SLOT] = 0x3f80;
    last[GRANELLO_DT2_POS_SLOT] = 0x1e00;
    struct granello_controls controls = {.position_mod = -0.3, .scan = 0.4};

    assert(granello_dt2_frame_controls(&controls, frame, GRANELLO_DT2_FRAME_STRIDE, 0, 0));
    assert(controls.size_ms == 12 && controls.position == 0 && controls.position_mod == 0);
    assert(granello_dt2_frame_controls(&controls, frame, GRANELLO_DT2_FRAME_STRIDE, 15, 0x3c00));
    assert(fabs(controls.size_ms - 126) < 1e-10 && controls.position == 0.25);
    assert(controls.position_mod == 0.25);
    assert(granello_dt2_frame_controls(&controls, frame, GRANELLO_DT2_FRAME_STRIDE, 15, 0));
    assert(controls.position == 0.25 && controls.position_mod == -0.25);

    last[GRANELLO_DT2_SIZE_SLOT] = 0x7fff;
    last[GRANELLO_DT2_POS_SLOT] = 0x7fff;
    assert(granello_dt2_frame_controls(&controls, frame, GRANELLO_DT2_FRAME_STRIDE, 15, UINT16_MAX));
    assert(controls.size_ms == 240 && controls.position == 1);
    assert(!granello_dt2_frame_controls(&controls, frame, 70, 0, 0));
    assert(!granello_dt2_frame_controls(&controls, frame, GRANELLO_DT2_FRAME_STRIDE, 16, 0));
    assert(controls.size_ms == 240 && controls.position == 1);
    assert(controls.position_mod == 0 && controls.scan == 0.4);
    controls.scan = 0;
    assert(!granello_dt2_scan_turn(&controls, false, 2, 8));
    assert(!granello_dt2_scan_turn(&controls, true, 3, 8));
    assert(controls.scan == 0);
    assert(granello_dt2_scan_turn(&controls, true, 2, -8) && controls.scan == -0.125);
    assert(granello_dt2_scan_turn(&controls, true, 2, 10) && controls.scan == 0);
    assert(granello_dt2_scan_turn(&controls, true, 2, 8) && controls.scan == 0.125);
    assert(granello_dt2_scan_turn(&controls, true, 2, INT_MAX) && controls.scan == 1);
    assert(granello_dt2_scan_turn(&controls, true, 2, INT_MIN) && controls.scan == 0);
    assert(granello_dt2_scan_turn(&controls, true, 2, INT_MIN) && controls.scan == -1);
    puts("Granello: Digitakt II SRC mapping, POS LFO delta and bipolar SCAN on B passed");
}
