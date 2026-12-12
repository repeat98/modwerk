| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Model:Cycles base: the PRESET browser's sites for machines that play samples (sample.c, base.json), OS 1.13.
| The browser reads a file through 0x400a3052, with a0 = &result {sound, control block} and 4(sp) = the file's entry
| {inode, id, size, -}. At both sites that call becomes a jsr here: mw_sample_browse(result, entry, track, preview)
| fills the result when the file is a sample and the track's machine plays samples; otherwise the call goes on to 0x400a3052
| with the stack and a0 as it found them, and the OS reads the file as a preset, as before. Either way d0 = a0 =
| &result on return, as 0x400a3052 leaves them. The C keeps d2-d7/a2-a6. Cycles One-Shot holds the same two sites
| (its hooks.S, on a unit since its 0.16).

        .text
        .extern mw_sample_browse

| 0x400a6602 (6 bytes, jsr): the browser opens a file into a track. a2 points at the browser's holder; the browser's
| word +664 is the track it loads into.
        .globl  mw_sample_open
mw_sample_open:
        move.l  %a0,-(%sp)
        clr.l   -(%sp)                          | not a preview
        movea.l (%a2),%a1
        move.l  664(%a1),-(%sp)                 | the track
        move.l  16(%sp),-(%sp)                  | &entry
        move.l  12(%sp),-(%sp)                  | &result
        jsr     mw_sample_browse
        lea     16(%sp),%sp
        movea.l (%sp)+,%a0
        tst.l   %d0
        beq.s   1f
        move.l  %a0,%d0
        rts
1:      jmp     0x400a3052

| 0x400a6426 (6 bytes, jsr), in the cursor's preview (0x400a63ac): the cursor rests on a file. a2 is the browser itself,
| its word +664 the track. With a sound in the result the OS copies it into its preview buffer and marks it (0x400a647c),
| so the pads and the TRIG keys play the sample, as they play a preset under the cursor.
        .globl  mw_sample_preview
mw_sample_preview:
        move.l  %a0,-(%sp)
        moveq   #1,%d0
        move.l  %d0,-(%sp)                      | a preview
        move.l  664(%a2),-(%sp)                 | the track
        move.l  16(%sp),-(%sp)                  | &entry
        move.l  12(%sp),-(%sp)                  | &result
        jsr     mw_sample_browse
        lea     16(%sp),%sp
        movea.l (%sp)+,%a0
        tst.l   %d0
        beq.s   1f
        move.l  %a0,%d0
        rts
1:      jmp     0x400a3052
