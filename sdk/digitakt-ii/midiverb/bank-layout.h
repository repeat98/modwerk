/* SPDX-License-Identifier: MIT
 * Link layout for the distributable engine. These dummy initializers reserve
 * the program section at its linked addresses. The engine export strips the
 * entire section and has no loadable USB header. A normal package build
 * always uses the verified, private bank instead. */
#include <stdint.h>
#define MV_PROGRAMS 225
#define MV_VALUES 102
#define MV_RING 15608
#define MV_UNITS_MAX 179
#define MV_ELEMENTS_MAX 60
#define MV_WAITING_MAX 91
#define MV_STATIC_MAX 182
#define MV_INSIDE_MAX 56
#define MV_LFO_WORDS 83
#define MV_LFO_BLOCKS 20
#define MV_NO_LFO 255
#define MV_POOL 14649
#define MV_TOKENS 1262

static const uint16_t mv_pool[MV_POOL] = { 1 };
static const uint16_t mv_tok_at[MV_TOKENS] = { 1 };
static const uint8_t mv_tok_len[MV_TOKENS] = { 1 };
static const uint16_t mv_first[MV_PROGRAMS + 1] = { 1 };
static const uint8_t mv_lfo_of[MV_PROGRAMS] = { 1 };
static const uint16_t mv_lfo[MV_LFO_BLOCKS][MV_LFO_WORDS] = { { 1 } };
static const uint8_t mv_value[3][MV_VALUES] = { { 1 } };
