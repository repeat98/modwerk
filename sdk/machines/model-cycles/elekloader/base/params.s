| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Model:Cycles base: the sites of a machine's params P1 .. P4 (params.c, base.json), OS 1.13. Each keeps the
| registers the code after it reads; the C it calls keeps d2-d7/a2-a6.

        .text
        .extern mw_param_lfo, mw_param_lfo_keep, mw_params_machine_set

| 0x4001e814 (6 bytes, jmp to params.c's mw_param_knob): ParameterPageView's knob lookup, (view, knob, FUNC, track) on
| the stack as C passes them; only its vtable (0x401005a8) reaches it. mw_param_knob_stock is stock's lookup: the two
| replaced instructions (lea -52(sp),sp ; moveq #13,d0), then on into its body.
        .globl  mw_param_knob_stock
mw_param_knob_stock:
        lea     -52(%sp),%sp
        moveq   #13,%d0
        jmp     0x4001e81a

| 0x4001f886 (6 bytes, jsr): ParameterPageView's encoder handler asks whether TRACK is held (pea 2 ; jsr (a4), a4
| isKeyHeld), on every turn and before every edit (a turn or FUNC 0x4001f950, a p-lock 0x4001f962, Control All
| 0x4001f912); d3 is the descriptor under the knob. On descriptor 5, the popup that changes nothing: the handler's end
| (0x4001f96a, which restores its registers from fp) with d4 = 0, no edit. Else the question, as the replaced bytes
| asked it: TRACK's code where the pea put it, back to the handler.
        .globl  mw_param_keys_site
mw_param_keys_site:
        moveq   #5,%d0
        cmp.l   %d3,%d0
        bne.s   1f
        moveq   #0,%d4
        jmp     0x4001f96a
1:      movea.l (%sp),%a1
        move.l  #2,(%sp)
        move.l  %a1,-(%sp)
        jmp     (%a4)

| 0x4001ead8 (6 bytes, jsr): LFO + a knob (0x4001eaa2), in place of move.l (a0,d2.l*4),d2 ; tst.l a0: a0 the knob list
| the OS built from the machine record, d2 the knob (0 PITCH, 1 DECAY, 2 .. 5 COLOR .. CONTOUR). d2 = mw_param_lfo(knob,
| the list's descriptor), then tst.l a0 for the beq that follows. A knob without a param (mw_param_lfo_keep): the list
| freed as the routine frees it (0x400802ec), then its end (0x4001eccc) with no destination set. d0, d1, a1 are free.
        .globl  mw_param_lfo_site
mw_param_lfo_site:
        move.l  %a0,-(%sp)
        move.l  (%a0,%d2.l*4),-(%sp)
        move.l  %d2,-(%sp)
        jsr     mw_param_lfo
        addq.l  #8,%sp
        move.l  %d0,%d2
        movea.l (%sp)+,%a0
        tst.b   mw_param_lfo_keep
        bne.s   1f
        tst.l   %a0
        rts
1:      addq.l  #4,%sp
        tst.l   %a0
        beq.s   2f
        move.l  %a0,-(%sp)
        jsr     0x400802ec
        addq.l  #4,%sp
2:      jmp     0x4001eccc

| 0x400147fe (6 bytes, jsr): the machine setter (0x4001477e), when the machine changed, in place of jsr 0x40014072 ;
| addq.l #4,sp, the track pushed by the instruction before. The reset as stock calls it, then mw_params_machine_set
| (track), then the track popped, as the replaced addq did. a2-a4, d2-d4 are read after it, a0 and d0 written first.
        .globl  mw_param_machine_site
mw_param_machine_site:
        move.l  4(%sp),-(%sp)
        jsr     0x40014072
        addq.l  #4,%sp
        move.l  4(%sp),-(%sp)
        jsr     mw_params_machine_set
        addq.l  #4,%sp
        movea.l (%sp)+,%a0
        addq.l  #4,%sp
        jmp     (%a0)

| The pattern's p-lock rows (model27 notes/47 §4.3, notes/63 §25). The pattern's file keeps a row per index and track,
| the index of k from 0x4010ee4c, which has 23 entries and is read without a bound by the full save (0x4005b95c) and the
| update of one p-lock (0x4005ba90): a p-lock of k 23 and above landed on LFO Speed, Multiplier ..., k 32's on index 9,
| which loads on k 9, the machine. Their leas (keep2 at 0x4005b996 and 0x4005bac8) read mw_ptab: k 0 .. 22 as stock,
| 23 .. 31 -> 24 .. 32 and 32 -> 18, indices stock never writes. mw_ptab_conv, a jmp from 0x4005aa34 over moveq #23,d2 ;
| cmp.l d0,d2 ; bcc.s in 0x4005aa1a (track, index -> k), tracks 0 .. 5: index 18 -> k 32, 24 .. 32 -> k = index - 1,
| 0 .. 23 through stock's table, past 32 none. The stock OS loads index 18 on k 0 and 24 .. 32 on nothing.
        .globl  mw_ptab, mw_ptab_conv
mw_ptab_conv:
        moveq   #18,%d2
        cmp.l   %d0,%d2
        beq.s   3f
        moveq   #23,%d2
        cmp.l   %d0,%d2
        bcc.s   1f
        moveq   #32,%d2
        cmp.l   %d0,%d2
        bcs.s   2f
        subq.l  #1,%d0
        jmp     0x4005aa50
1:      jmp     0x4005aa46
2:      jmp     0x4005aa3a
3:      moveq   #32,%d0
        jmp     0x4005aa50

        .section .rodata
        .p2align 2
mw_ptab:
        .long   0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23
        .long   24, 25, 26, 27, 28, 29, 30, 31, 32, 18
