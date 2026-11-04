/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_STOCK_UI_H
#define EN_STOCK_UI_H
#include "engine.h"
/* Page objects are contributed through core-a4's existing view registry.
 * Page numbers remain provisional until the complete module declares claims. */
void en_a4_ui_bind(en_pattern states[4], void (*changed)(unsigned track));
#endif
