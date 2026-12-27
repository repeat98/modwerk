/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_UI_H
#define EN_UI_H
#include "engine.h"
#define EN_PAGES 2
#define EN_KNOBS 10
#define EN_TEXT 12
#define EN_RHYTHM_PAGE_TITLE "LOOM"
extern const char en_generated[];
void en_status(const en_pattern *pattern, const char *message);
const char *en_status_text(const en_pattern *pattern);
unsigned en_copy_source(void);
const char *en_page_title(unsigned page);
const char *en_knob_label(const en_pattern *p, unsigned page, unsigned knob);
void en_knob_text(const en_pattern *p, unsigned page, unsigned knob, char out[EN_TEXT]);
void en_rhythm_text(unsigned chosen, unsigned effective, char out[EN_TEXT]);
int en_knob_active(const en_pattern *p, unsigned page, unsigned knob);
/* Whole detents from the platform adapter. Knob J on VARY signals a native
 * action, clockwise for Generate and counterclockwise for Undo. */
int en_turn(en_pattern *p, unsigned page, unsigned knob, int detents);
#endif
