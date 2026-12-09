/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The base's version for people: SETTINGS > MODWERK > STATUS shows it, ident sends it (major << 16 | minor << 8 |
 * patch) so the site can offer an update. Raise it with every base released. The released base before it (imported
 * core 1.1, d7ec4d3c) had none and counts as 0.1. */
#include <stdint.h>
#define MAJOR 0
#define MINOR 2
#define PATCH 0
#define TEXT(n) #n
#define DOTTED(a, b, c) TEXT(a) "." TEXT(b) "." TEXT(c)
const char mw_base_version[] = DOTTED(MAJOR, MINOR, PATCH);
const uint32_t mw_base_version_word = MAJOR << 16 | MINOR << 8 | PATCH;
