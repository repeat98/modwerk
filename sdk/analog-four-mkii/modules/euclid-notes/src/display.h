/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_DISPLAY_H
#define EN_DISPLAY_H
#include "ui.h"
/* Framebuffer-independent monochrome drawing. The device adapter supplies the
 * rectangle primitive and calls this only while one of our pages is visible. */
typedef void (*en_rect)(void *ctx, int x, int y, int w, int h, int white);
void en_draw(const en_pattern *p, unsigned page, unsigned track, unsigned steps,
             const char *feedback, en_rect rect, void *ctx);
#endif
