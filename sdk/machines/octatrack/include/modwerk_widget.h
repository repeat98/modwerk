/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_WIDGET_H
#define MODWERK_WIDGET_H
#include <stdint.h>

/* Octatrack parameter-cell widget ABI, used by machine-page descriptors and
 * FX page recipes. A callback can call the stock widget, then draw an icon. */
typedef void (*modwerk_parameter_widget)(int x, int y, unsigned slot, int value, unsigned flags,
                                         void (*format)(char *, int), uint32_t surface);

#define MODWERK_STOCK_PARAMETER_WIDGET ((modwerk_parameter_widget)(uintptr_t)0x400479b4u)

#endif
