/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
/* Compile for the actual target and extract .rodata: host sizeof differs. */
const unsigned en_target_sizes[4]={sizeof(en_settings),sizeof(en_pattern),sizeof(en_cursor),EN_SNAPSHOT_BYTES};
