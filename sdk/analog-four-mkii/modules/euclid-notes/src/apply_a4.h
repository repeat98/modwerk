/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_APPLY_A4_H
#define EN_APPLY_A4_H
#include "engine.h"
#include "stock_a4.h"
/* UI task only. Replaces selected track's note trigs; requires advanced scale.
 * Disabled patterns and invalid requests are rejected before any mutation. */
int en_a4_apply(const en_a4_selection *selection,const en_pattern *pattern);
#endif
