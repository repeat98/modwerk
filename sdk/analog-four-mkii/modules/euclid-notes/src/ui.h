/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_UI_H
#define EN_UI_H
#include "engine.h"
#define EN_PAGES 2
#define EN_KNOBS 10
#define EN_TEXT 12
void en_status(const char *message);
const char *en_page_title(unsigned page);
const char *en_knob_label(unsigned page, unsigned knob);
void en_knob_text(const en_pattern *p, unsigned page, unsigned knob, char out[EN_TEXT]);
int en_knob_active(const en_pattern *p, unsigned page, unsigned knob);
/* Whole detents from the platform adapter, not raw 8.8 deltas. Reroll actions
 * ignore negative turns and fire once per event, regardless of acceleration. */
int en_turn(en_pattern *p, unsigned page, unsigned knob, int detents);
#endif
