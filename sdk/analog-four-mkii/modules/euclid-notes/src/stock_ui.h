/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_STOCK_UI_H
#define EN_STOCK_UI_H
#include "engine.h"
#include "stock_a4.h"
#define EN_LIVE_FEEDBACK 1
#define EN_COPY_SETTINGS 1
int en_a4_turn(const en_a4_selection *selection, unsigned page, unsigned knob, int detents);
const char *en_a4_feedback(const en_a4_selection *selection);
/* Page objects are contributed through core-a4's existing view registry.
 * Page numbers remain provisional until the complete module declares claims. */
void en_a4_ui_bind(en_pattern states[4], void (*changed)(unsigned track));
#endif
