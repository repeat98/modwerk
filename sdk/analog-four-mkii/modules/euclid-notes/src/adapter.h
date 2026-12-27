/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_ADAPTER_H
#define EN_ADAPTER_H
#include "engine.h"
/* Required OS 1.56 adapter contract, NOT a claim that the current core exports
 * these functions. No guessed addresses or substitute clock are supplied.
 *
 * The eventual adapter must:
 * - dispatch exact stock step boundaries after track speed/swing/microtiming;
 * - distinguish PLAY/restart, continue, loop, pattern change and STOP;
 * - route notes through the stock internal voice scheduler (and its note-offs);
 * - read current track, pattern, page and modal window without stealing keys;
 * - preserve the full generated sequence and settings with its owning pattern;
 * - prove callers/task context and bounded cost before wiring a render hook.
 *
 * engine.c/ui.c/display.c are executable independently for behavioral tests.
 * main.c intentionally refuses firmware compilation until this contract has
 * an inspected and emulator-tested implementation. */
#endif
