| SPDX-License-Identifier: GPL-3.0-or-later
| Improved FX Routing: LOW MONO, the delay's and the reverb's returns made mono below a frequency (knob F on the
| DISTORTION page). Stock OS 1.74, ev_render_out: the end of the audio block, after the send mixer has run the delay
| (output 0x80007c44) and the reverb (output 0x80007b44, over its input). Stock's two return mixers (0x4010eb92, PRE,
| and 0x4010ec6a, POST) read both buffers in the next block, before the send mixer writes them again, and nothing
| else reads them; so filtering them here changes only what reaches the returns, with no latency added. A delay or
| reverb block of the base's slots writes the same two buffers, so it gets the same treatment.
|
| Each buffer holds 32 frames, L and R interleaved, Q31. Per return, a state-variable filter (Chamberlin, Q 0.707:
| 12 dB an octave) runs on the side S = L/2 - R/2:
|     low = lp + 1.414 bp           (what the filter takes out of S: S - high-pass; in ACC0, saturating)
|     L' = L - g low,  R' = R + g low     (g low one word for both: L' + R' = L + R exactly, unless a side saturates)
|     bp += f (S - low),  lp += f bp
| So the mid, L + R, is never changed, and the side keeps only what lies above the corner. g fades the effect in and
| out over 16 blocks (about 11 ms) when the knob reaches or leaves OFF; f is 2 sin(pi fc / 48000) from lm_f, and moves
| with the knob from block to block (the filter's states carry over, so a sweep does not click).
|
| A buffer that holds only zeros is left as it is and its states are cleared. The base's lean engine relies on it: a
| resting delay sets its output to zero once and then does not write it again for as long as it rests, so anything
| written there would stay and be filtered again every block. Zeros come only from silence (power-on, a resting
| delay or reverb, an unsent effect, a slot block at rest); stock's own effects never return to exact zero after use.
|
| The handler is entered through core_render_out with the interrupted task's EMAC already restored (0x401216a6..c0):
| it saves and restores that state as stock does (MACSR to 0 first, then the accumulators and their extensions), and
| keeps d2-d7/a2-a6. With LOW MONO off and the fade done it returns after a few instructions.

        .equ    DELAY_OUT,      0x80007c44
        .equ    REVERB_OUT,     0x80007b44
        .equ    FRAMES,         32
        .equ    MACSR_FRAC,     0xa0            | fractional, saturating, truncating: stock's FX setting
        .equ    G_ONE,          0x7fffffff
        .equ    G_STEP,         0x400000        | per frame: 1 over 16 blocks of 32 frames
        .equ    K_Q,            0x3504f334      | 1/Q - 1 = 0.414 in Q31 (the 1 is a MAC by G_ONE). Not 0.7071 with
                                                | the MAC's <<1 scale: on a MKII (LMC2, 2 Dec 2026) that gave Q 1.4, a
                                                | 3 dB peak above the corner

        .data
        .align  2
        .globl  lm_eng
lm_eng: .long   0                               | the engine word of knob F (8.8), set at ev_project
lm_g:   .long   0                               | the fade, Q31
lm_f:   .long   0                               | the corner's coefficient while it plays
lm_st:  .long   0, 0, 0, 0                      | lp, bp of the delay's return, then of the reverb's

        .text
        .globl  lm_render_out
        .align  2
lm_render_out:
        move.l  lm_eng,%d0
        beq.s   9f
        movea.l %d0,%a0
        move.w  (%a0),%d0                       | 8.8; locks and performances may push it past the range
        ext.l   %d0
        asr.l   #8,%d0
        bgt.s   1f
        tst.l   lm_g
        bne.s   2f                              | off, still fading out
9:      rts
1:      moveq   #127,%d1
        cmp.l   %d1,%d0
        ble.s   3f
        move.l  %d1,%d0
3:      lea     lm_ftab,%a0
        move.l  (%a0,%d0.l*4),%d1
        move.l  %d1,lm_f
        moveq   #1,%d0                          | the fade's target: in
        bra.s   4f
2:      clr.l   %d0                             | target: out
4:      lea     -76(%sp),%sp
        movem.l %d2-%d7/%a2-%a5,(%sp)           | 40 bytes, then the EMAC's 7 words, 28 bytes, at 40(%sp)
        move.l  %d0,%d7                         | the target, for now
        move.l  %macsr,%d0
        move.l  #0,%macsr
        move.l  %accext01,%d1
        move.l  %accext23,%d2
        movclr.l %acc0,%d3
        movclr.l %acc1,%d4
        movclr.l %acc2,%d5
        movclr.l %acc3,%d6
        movem.l %d0-%d6,40(%sp)                 | macsr, ext01, ext23, acc0-3 (28 bytes: 40..67)
        move.l  #MACSR_FRAC,%macsr
        | The fade over this block: g from lm_g to its end, a step a frame.
        move.l  lm_g,%d6
        move.l  #G_STEP,%d0
        tst.l   %d7
        bne.s   5f
        neg.l   %d0
5:      movea.l %d0,%a3                         | the step
        lsl.l   #5,%d0                          | 32 frames
        move.l  %d6,%d1
        add.l   %d0,%d1                         | g at the block's end, clamped below
        tst.l   %d7
        beq.s   6f
        cmp.l   #G_ONE,%d1                      | unsigned: g + 2^27 stays below 2^32
        bls.s   8f
        move.l  #G_ONE,%d1
        bra.s   8f
6:      tst.l   %d1
        bgt.s   8f
        clr.l   %d1
8:      move.l  %d1,lm_g                        | exact: the frames' steps below may end a little short
        sub.l   %d6,%d1                         | the block's whole move, then a frame's
        asr.l   #5,%d1
        movea.l %d1,%a3
        move.l  lm_f,%d7
        movea.l #K_Q,%a1
        movea.l #G_ONE,%a2
        lea     lm_st,%a5
        lea     DELAY_OUT,%a0
        bsr.s   lm_return
        lea     REVERB_OUT,%a0
        lea     8(%a5),%a5
        bsr.s   lm_return
        tst.l   lm_g
        bne.s   10f
        clr.l   lm_st                           | faded out: start clean next time
        clr.l   lm_st+4
        clr.l   lm_st+8
        clr.l   lm_st+12
10:     move.l  #0,%macsr
        movem.l 40(%sp),%d0-%d6
        move.l  %d3,%acc0
        move.l  %d4,%acc1
        move.l  %d5,%acc2
        move.l  %d6,%acc3
        move.l  %d1,%accext01
        move.l  %d2,%accext23
        move.l  %d0,%macsr
        movem.l (%sp),%d2-%d7/%a2-%a5
        lea     76(%sp),%sp
        rts

| One return: a0 its buffer, a5 its two states, d6 g at the block's start, a3 g's step a frame, d7 f, a1 K_Q,
| a2 G_ONE.
| Leaves d6 as it found it. Uses d0-d5, a4.
lm_return:
        movea.l %a0,%a4
        moveq   #16,%d1
1:      move.l  (%a4)+,%d0                      | all zero?
        or.l    (%a4)+,%d0
        or.l    (%a4)+,%d0
        or.l    (%a4)+,%d0
        bne.s   2f
        subq.l  #1,%d1
        bne.s   1b
        clr.l   (%a5)                           | silence: leave it, clear the states
        clr.l   4(%a5)
        rts
2:      move.l  %d6,-(%sp)
        movem.l (%a5),%d4-%d5                   | lp, bp
        lea     8*FRAMES(%a0),%a4               | the end
3:      movem.l (%a0),%d0-%d1                   | L, R
        move.l  %d4,%acc0
        mac.l   %d5,%a2,%acc0                   | + bp (times 1 - 2^-31)
        mac.l   %d5,%a1,%acc0                   | + 0.414 bp: low = lp + 1.414 bp, all in ACC0, so it saturates
        move.l  %d0,%d3
        asr.l   #1,%d3
        move.l  %d1,%d2
        asr.l   #1,%d2
        sub.l   %d2,%d3                         | S
        move.l  %d5,%acc3
        mac.l   %d3,%d7,%acc3                   | bp + f S
        move.l  %acc0,%d2                       | low
        mac.l   %d2,%d6,%acc1                   | g low (ACC1 is clear: cleared at entry and below)
        msac.l  %d2,%d7,%acc3                   | bp + f (S - low)
        add.l   %a3,%d6                         | g steps
        movclr.l %acc1,%d2                      | g low, one word for both sides: L + R stays exact
        sub.l   %d2,%d0                         | L - g low
        bvs.s   5f
4:      add.l   %d2,%d1                         | R + g low
        bvs.s   6f
7:      movem.l %d0-%d1,(%a0)
        addq.l  #8,%a0
        move.l  %acc3,%d5                       | bp
        move.l  %d4,%acc0
        mac.l   %d5,%d7,%acc0                   | lp + f bp
        cmpa.l  %a4,%a0
        move.l  %acc0,%d4                       | lp
        bne.s   3b
        movem.l %d4-%d5,(%a5)
        move.l  (%sp)+,%d6
        rts
| A side past full scale (only near it, with L and R apart): the wrapped word's sign says which end.
5:      move.l  %d0,%d3
        add.l   %d3,%d3
        subx.l  %d3,%d3                         | -1 if the wrapped word is negative
        eori.l  #0x80000000,%d3                 | then 0x7fffffff, else 0x80000000
        move.l  %d3,%d0
        bra.s   4b
6:      move.l  %d1,%d3
        add.l   %d3,%d3
        subx.l  %d3,%d3
        eori.l  #0x80000000,%d3
        move.l  %d3,%d1
        bra.s   7b

        .section .rodata
        .align  2
| f = 2 sin(pi fc / 48000) in Q31; fc = 40 x 7.5^((v - 1) / 126) Hz, 40 to 300 Hz in 127 steps; 0 is OFF.
lm_ftab:
        .long   0           | 0: OFF
        .long   11244185   | 1: 40.0 Hz
        .long   11425439   | 2: 40.6 Hz
        .long   11609615   | 3: 41.3 Hz
        .long   11796760   | 4: 42.0 Hz
        .long   11986921   | 5: 42.6 Hz
        .long   12180148   | 6: 43.3 Hz
        .long   12376489   | 7: 44.0 Hz
        .long   12575996   | 8: 44.7 Hz
        .long   12778718   | 9: 45.5 Hz
        .long   12984708   | 10: 46.2 Hz
        .long   13194019   | 11: 46.9 Hz
        .long   13406704   | 12: 47.7 Hz
        .long   13622817   | 13: 48.5 Hz
        .long   13842414   | 14: 49.2 Hz
        .long   14065551   | 15: 50.0 Hz
        .long   14292284   | 16: 50.8 Hz
        .long   14522673   | 17: 51.7 Hz
        .long   14756775   | 18: 52.5 Hz
        .long   14994651   | 19: 53.3 Hz
        .long   15236361   | 20: 54.2 Hz
        .long   15481968   | 21: 55.1 Hz
        .long   15731534   | 22: 56.0 Hz
        .long   15985122   | 23: 56.9 Hz
        .long   16242799   | 24: 57.8 Hz
        .long   16504629   | 25: 58.7 Hz
        .long   16770679   | 26: 59.7 Hz
        .long   17041018   | 27: 60.6 Hz
        .long   17315715   | 28: 61.6 Hz
        .long   17594840   | 29: 62.6 Hz
        .long   17878465   | 30: 63.6 Hz
        .long   18166661   | 31: 64.6 Hz
        .long   18459503   | 32: 65.7 Hz
        .long   18757065   | 33: 66.7 Hz
        .long   19059424   | 34: 67.8 Hz
        .long   19366657   | 35: 68.9 Hz
        .long   19678842   | 36: 70.0 Hz
        .long   19996060   | 37: 71.1 Hz
        .long   20318390   | 38: 72.3 Hz
        .long   20645917   | 39: 73.4 Hz
        .long   20978723   | 40: 74.6 Hz
        .long   21316894   | 41: 75.8 Hz
        .long   21660516   | 42: 77.1 Hz
        .long   22009677   | 43: 78.3 Hz
        .long   22364467   | 44: 79.6 Hz
        .long   22724975   | 45: 80.8 Hz
        .long   23091294   | 46: 82.1 Hz
        .long   23463519   | 47: 83.5 Hz
        .long   23841743   | 48: 84.8 Hz
        .long   24226064   | 49: 86.2 Hz
        .long   24616580   | 50: 87.6 Hz
        .long   25013391   | 51: 89.0 Hz
        .long   25416598   | 52: 90.4 Hz
        .long   25826304   | 53: 91.9 Hz
        .long   26242615   | 54: 93.4 Hz
        .long   26665636   | 55: 94.9 Hz
        .long   27095477   | 56: 96.4 Hz
        .long   27532245   | 57: 97.9 Hz
        .long   27976054   | 58: 99.5 Hz
        .long   28427017   | 59: 101.1 Hz
        .long   28885249   | 60: 102.8 Hz
        .long   29350868   | 61: 104.4 Hz
        .long   29823992   | 62: 106.1 Hz
        .long   30304742   | 63: 107.8 Hz
        .long   30793241   | 64: 109.5 Hz
        .long   31289614   | 65: 111.3 Hz
        .long   31793989   | 66: 113.1 Hz
        .long   32306493   | 67: 114.9 Hz
        .long   32827258   | 68: 116.8 Hz
        .long   33356418   | 69: 118.7 Hz
        .long   33894107   | 70: 120.6 Hz
        .long   34440463   | 71: 122.5 Hz
        .long   34995625   | 72: 124.5 Hz
        .long   35559736   | 73: 126.5 Hz
        .long   36132940   | 74: 128.5 Hz
        .long   36715383   | 75: 130.6 Hz
        .long   37307215   | 76: 132.7 Hz
        .long   37908585   | 77: 134.9 Hz
        .long   38519649   | 78: 137.0 Hz
        .long   39140563   | 79: 139.2 Hz
        .long   39771485   | 80: 141.5 Hz
        .long   40412576   | 81: 143.8 Hz
        .long   41064000   | 82: 146.1 Hz
        .long   41725925   | 83: 148.4 Hz
        .long   42398518   | 84: 150.8 Hz
        .long   43081953   | 85: 153.3 Hz
        .long   43776403   | 86: 155.7 Hz
        .long   44482047   | 87: 158.2 Hz
        .long   45199064   | 88: 160.8 Hz
        .long   45927638   | 89: 163.4 Hz
        .long   46667955   | 90: 166.0 Hz
        .long   47420205   | 91: 168.7 Hz
        .long   48184579   | 92: 171.4 Hz
        .long   48961273   | 93: 174.2 Hz
        .long   49750486   | 94: 177.0 Hz
        .long   50552419   | 95: 179.8 Hz
        .long   51367277   | 96: 182.7 Hz
        .long   52195269   | 97: 185.7 Hz
        .long   53036606   | 98: 188.7 Hz
        .long   53891503   | 99: 191.7 Hz
        .long   54760179   | 100: 194.8 Hz
        .long   55642855   | 101: 197.9 Hz
        .long   56539757   | 102: 201.1 Hz
        .long   57451115   | 103: 204.4 Hz
        .long   58377161   | 104: 207.7 Hz
        .long   59318132   | 105: 211.0 Hz
        .long   60274269   | 106: 214.4 Hz
        .long   61245815   | 107: 217.9 Hz
        .long   62233019   | 108: 221.4 Hz
        .long   63236133   | 109: 225.0 Hz
        .long   64255414   | 110: 228.6 Hz
        .long   65291122   | 111: 232.3 Hz
        .long   66343521   | 112: 236.0 Hz
        .long   67412881   | 113: 239.8 Hz
        .long   68499474   | 114: 243.7 Hz
        .long   69603579   | 115: 247.6 Hz
        .long   70725477   | 116: 251.6 Hz
        .long   71865455   | 117: 255.7 Hz
        .long   73023803   | 118: 259.8 Hz
        .long   74200819   | 119: 264.0 Hz
        .long   75396802   | 120: 268.2 Hz
        .long   76612059   | 121: 272.6 Hz
        .long   77846899   | 122: 276.9 Hz
        .long   79101637   | 123: 281.4 Hz
        .long   80376595   | 124: 285.9 Hz
        .long   81672098   | 125: 290.6 Hz
        .long   82988477   | 126: 295.2 Hz
        .long   84326067   | 127: 300.0 Hz
