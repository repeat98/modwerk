// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#ifndef FUNC_GIRO_H
#define FUNC_GIRO_H
#define FG_KEY(k) (*(volatile uint32_t *)(uintptr_t)(0x46c7d8eeu + 24u * (k)))
#define FG_FUNC 0x2du

static int fg_step(int slot, int detents, int value, int lo, int hi, int centre, int octave)
{
    int v = value;
    if (!detents) return value;
    if (FG_KEY(FG_FUNC)) {
        if (octave > 0) {
            int d = v - centre, n = d / octave;
            if (detents > 0) n = d < 0 && d % octave ? n : n + 1;
            else n = d > 0 && d % octave ? n : n - 1;
            v = centre + n * octave;
        } else if (centre < 0) v = detents > 0 ? hi : lo;
        else if (detents > 0) v = v < centre ? centre : hi;
        else v = v > centre ? centre : lo;
    } else v += detents * (FG_KEY(56u + (unsigned)slot % 6u) ? 7 : 1);
    return v < lo ? lo : v > hi ? hi : v;
}
#endif
