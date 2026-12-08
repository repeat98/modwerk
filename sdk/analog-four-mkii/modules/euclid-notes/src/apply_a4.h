/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_APPLY_A4_H
#define EN_APPLY_A4_H
#include "engine.h"
#include "stock_a4.h"
/* UI task only. Publish hits only after validating the planned note values.
 * The caller checks that the selected track is empty. */
int en_a4_apply(const en_a4_selection *selection, en_pattern *pattern, const en_settings *s);
#endif
