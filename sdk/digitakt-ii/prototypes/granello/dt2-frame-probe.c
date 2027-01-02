/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Private emulator fixture. Reuses the development base's SAMPLE test machine. */
#include <mk2/machines.h>
#include "dt2-src.h"

const struct dt2_machine dt2_test_machine = {
    .type = 7,
    .stands_for = 0,
    .strings = {"Granello Probe", "GRNP", 0},
    .knobs = GRANELLO_DT2_SRC_KNOBS,
};

/* The development base's USB upload staging area is idle during this replay. */
#define TRACE ((volatile uint32_t *)0x47ef8000u)

void granello_probe_before(int16_t *row, int stride)
{
    if (stride != GRANELLO_DT2_FRAME_STRIDE) return;
    TRACE[1] = (uint32_t)(uint16_t)row[GRANELLO_DT2_SIZE_SLOT] << 16 | (uint16_t)row[GRANELLO_DT2_POS_SLOT];
    TRACE[0] += 1;
}
