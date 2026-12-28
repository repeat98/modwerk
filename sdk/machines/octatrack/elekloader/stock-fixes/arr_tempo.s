| SPDX-License-Identifier: GPL-3.0-or-later
| Choosing an arrangement, or a row of it, with arranger mode off keeps the open
| pattern's tempo (OS 1.40C).
|
| Applying an arrangement row (0x4004a100) sets the row's tempo before it goes
| to the row's pattern. With PATTERN TEMPO on and arranger mode off, stock's
| setters (0x4009c7c4, 0x4009c708) write it into the pattern in front, the one
| being left, and the next SAVE PROJECT keeps it. The row's pattern brings its
| own tempo right after (0x400a064c), so there is nothing to set.
|
| Arranger mode on, or PATTERN TEMPO off: stock's, the tempo is the project's.
| a0 = the arrangement + 22 * row, whose tempo is at +26; d0 = that tempo, 0 for
| none.
        .text
        .globl  mw_arr_tempo
        .set    PATTERN_TEMPO, 0x80000024       | byte: PATTERN TEMPO
        .set    ARRANGER_MODE, 0x460d1aec       | long: what 0x40033968 returns
        .set    ROW_TEMPO,     0x4004a45c       | sets the tempo in d0
        .set    ROW_PATTERN,   0x4004a614       | goes on to the row's pattern

| 0x4004a454: movew %a0@(26),%d0; beqw ROW_PATTERN
mw_arr_tempo:
        movew   %a0@(26),%d0
        beq.s   2f
        tstb    PATTERN_TEMPO
        beq.s   1f
        tstl    ARRANGER_MODE
        beq.s   2f
1:      jmp     ROW_TEMPO
2:      jmp     ROW_PATTERN
