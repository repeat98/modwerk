| SPDX-License-Identifier: GPL-3.0-or-later
| Improved FX Routing: SIDE HPF (LOW MONO until 0.4.1), the delay's and the reverb's returns made mono below a
| frequency by a high-pass on their side (knob F on the DISTORTION page). Stock OS 1.74, ev_render_out: the end of
| the audio block, after the send mixer has run the delay (output 0x80007c44) and the reverb (output 0x80007b44,
| over its input). Stock's two return mixers (0x4010eb92, PRE, and 0x4010ec6a, POST) read both buffers in the next
| block, before the send mixer writes them again, and nothing else reads them; so filtering them here changes only
| what reaches the returns, with no latency added. A delay or reverb block of the base's slots writes the same two
| buffers, so it gets the same treatment.
|
| Each buffer holds 32 frames, L and R interleaved, Q31. Per return, a 4-pole Butterworth high-pass (24 dB an octave,
| -3 dB at the corner shown) runs on the side S = L/2 - R/2: two state-variable filters (Chamberlin) in a row, Q 0.541
| then Q 1.307, the low Q first so that no state rises above S. Each stage takes out its own low = lp + bp / Q:
|     lowA = lpA + 1.848 bpA,  lowB = lpB + 0.765 bpB      (in accumulators, saturating)
|     L' = L - g (lowA + lowB),  R' = R + g (lowA + lowB)  (one word for both: L' + R' = L + R exactly, unless a side
|                                                           saturates; formed as twice g/2 (lowA + lowB), below)
|     bpA += f (S - lowA),         lpA += f bpA
|     bpB += f (S - lowA - lowB),  lpB += f bpB            (stage B's input, A's high-pass S - lowA, is never formed)
| So the mid, L + R, is never changed, and the side keeps only what lies above the corner. Both stages share f: a
| Butterworth's two pole pairs have one frequency. A Linkwitz-Riley (two stages at Q 0.707) would read -6 dB at the
| corner shown and take 0.5 dB more off the side an octave above it; its virtue, a low and a high band that sum flat,
| does nothing here, where the side's low band is thrown away. The sampled form's own error lifts the side far above
| the corner by 1 / (1 - f / 2 (1.848 + 0.765)): +0.46 dB at 300 Hz, +0.15 dB at 100 Hz (0.4.0's 2-pole: +0.25 dB,
| +0.08 dB); correcting it would need two more registers than the loop has. g fades the effect in and
| out over 16 blocks (about 11 ms) when the knob reaches or leaves OFF; f is 2 sin(pi fc / 48000) from shpf_f, and moves
| with the knob from block to block (the filter's states carry over, so a sweep does not click).
|
| A buffer that holds only zeros is left as it is and its states are cleared. The base's lean engine relies on it: a
| resting delay sets its output to zero once and then does not write it again for as long as it rests, so anything
| written there would stay and be filtered again every block. Zeros come only from silence (power-on, a resting
| delay or reverb, an unsent effect, a slot block at rest); stock's own effects never return to exact zero after use.
|
| The handler is entered through core_render_out with the interrupted task's EMAC already restored (0x401216a6..c0):
| it saves and restores that state as stock does (MACSR to 0 first, then the accumulators and their extensions), and
| keeps d2-d7/a2-a6. With SIDE HPF off and the fade done it returns after a few instructions.

        .equ    DELAY_OUT,      0x80007c44
        .equ    REVERB_OUT,     0x80007b44
        .equ    FRAMES,         32
        .equ    MACSR_FRAC,     0xa0            | fractional, saturating, truncating: stock's FX setting
        .equ    G_ONE,          0x7fffffff
        .equ    G_STEP,         0x400000        | per frame: 1 over 16 blocks of 32 frames
        .equ    K_A,            0x7641af3d      | cos(pi/8) = 0.924 in Q31: stage A's 1/Q, 1.848, is two MACs by it.
                                                | Never a MAC with the <<1 scale factor: on a MKII (LMC2, 2 Dec 2026)
                                                | that did not double, and gave Q 1.4, a 3 dB peak above the corner
        .equ    K_B,            0x61f78a9b      | 2 cos(3 pi/8) = 0.765 in Q31: stage B's 1/Q

        .data
        .align  2
        .globl  shpf_eng
shpf_eng: .long   0                               | the engine word of knob F (8.8), set at ev_project
shpf_g:   .long   0                               | the fade, Q31
shpf_f:   .long   0                               | the corner's coefficient while it plays
shpf_st:  .long   0, 0, 0, 0, 0, 0, 0, 0          | lpA, bpA, lpB, bpB of the delay's return, then of the reverb's

        .text
        .globl  shpf_render_out
        .align  2
shpf_render_out:
        move.l  shpf_eng,%d0
        beq.s   9f
        movea.l %d0,%a0
        move.w  (%a0),%d0                       | 8.8; locks and performances may push it past the range
        ext.l   %d0
        asr.l   #8,%d0
        bgt.s   1f
        tst.l   shpf_g
        bne.s   2f                              | off, still fading out
9:      rts
1:      moveq   #127,%d1
        cmp.l   %d1,%d0
        ble.s   3f
        move.l  %d1,%d0
3:      lea     shpf_ftab,%a0
        move.l  (%a0,%d0.l*4),%d1
        move.l  %d1,shpf_f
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
        | The fade over this block: g from shpf_g to its end, a step a frame.
        move.l  shpf_g,%d6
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
8:      move.l  %d1,shpf_g                      | exact: the frames' steps below may end a little short
        asr.l   #1,%d6                          | the loop runs on g / 2 (see shpf_return)
        asr.l   #1,%d1
        sub.l   %d6,%d1                         | the block's whole move, then a frame's
        asr.l   #5,%d1
        movea.l %d1,%a3
        move.l  shpf_f,%d7
        movea.l #K_A,%a1
        movea.l #K_B,%a2
        lea     shpf_st,%a5
        lea     DELAY_OUT,%a0
        bsr.s   shpf_return
        lea     REVERB_OUT,%a0
        lea     16(%a5),%a5
        bsr.s   shpf_return
        tst.l   shpf_g
        bne.s   10f
        clr.l   shpf_st                         | faded out: start clean next time
        clr.l   shpf_st+4
        clr.l   shpf_st+8
        clr.l   shpf_st+12
        clr.l   shpf_st+16
        clr.l   shpf_st+20
        clr.l   shpf_st+24
        clr.l   shpf_st+28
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

| One return: a0 its buffer, a5 its four states, d6 g / 2 at the block's start, a3 its step a frame, d7 f, a1 K_A,
| a2 K_B. Leaves d6 and a5 as it found them. Uses d0-d5, a4.
| It removes h = g/2 (lowA + lowB) twice from each side: the sum reaches 1.82 S just above the corner, so in one
| word it would clip once the side passed -5.2 dBFS there; h stays below 0.91 S. 2h in one word while it fits (it
| does unless a side is near full scale), else h twice, each step saturating.
shpf_return:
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
        clr.l   8(%a5)
        clr.l   12(%a5)
        rts
2:      move.l  %d6,-(%sp)
        move.l  %a5,-(%sp)
        movem.l (%a5),%d3-%d5                   | lpA, bpA, lpB
        movea.l 12(%a5),%a5                     | bpB: the loop needs every register
        lea     8*FRAMES(%a0),%a4               | the end
3:      move.l  %d3,%acc0
        mac.l   %d4,%a1,%acc0                   | lpA + 0.924 bpA
        movem.l (%a0),%d0-%d1                   | L, R
        mac.l   %d4,%a1,%acc0                   | + 0.924 bpA: lowA = lpA + 1.848 bpA, all in ACC0, so it saturates
        move.l  %d5,%acc2
        mac.l   %a5,%a2,%acc2                   | lowB = lpB + 0.765 bpB
        asr.l   #1,%d0
        asr.l   #1,%d1
        sub.l   %d1,%d0                         | S (two halves: cannot wrap)
        move.l  %d4,%acc3
        mac.l   %d0,%d7,%acc3                   | bpA + f S
        move.l  %acc0,%d1                       | lowA
        move.l  %a5,%acc0
        mac.l   %d0,%d7,%acc0                   | bpB + f S
        move.l  %acc2,%d2                       | lowB
        msac.l  %d1,%d7,%acc3                   | bpA + f (S - lowA)
        msac.l  %d1,%d7,%acc0
        msac.l  %d2,%d7,%acc0                   | bpB + f (S - lowA - lowB)
        mac.l   %d1,%d6,%acc1                   | g lowA (ACC1 is clear: cleared at entry and below)
        mac.l   %d2,%d6,%acc1                   | + g lowB
        add.l   %a3,%d6                         | g steps
        move.l  %acc3,%d4                       | bpA
        move.l  %d3,%acc2
        mac.l   %d4,%d7,%acc2                   | lpA + f bpA
        move.l  %acc0,%d2                       | bpB
        movea.l %d2,%a5
        move.l  %d5,%acc0
        mac.l   %d2,%d7,%acc0                   | lpB + f bpB
        movclr.l %acc1,%d2                      | h = g/2 (lowA + lowB), one word for both sides: L + R stays exact
        movem.l (%a0),%d0-%d1                   | L, R again
        add.l   %d2,%d2                         | 2h
        bvs.s   15f
        sub.l   %d2,%d0                         | L - g low
        bvs.s   5f
4:      add.l   %d2,%d1                         | R + g low
        bvs.s   6f
7:      movem.l %d0-%d1,(%a0)
        addq.l  #8,%a0
        move.l  %acc2,%d3                       | lpA
        cmpa.l  %a4,%a0
        move.l  %acc0,%d5                       | lpB (a move from an accumulator keeps the flags)
        bne.s   3b
        move.l  %a5,%d0                         | bpB
        movea.l (%sp)+,%a5
        movem.l %d3-%d5,(%a5)
        move.l  %d0,12(%a5)
        move.l  (%sp)+,%d6
        rts
| A side past full scale (only near it, with L and R apart): the wrapped word's sign says which end.
5:      add.l   %d0,%d0
        subx.l  %d0,%d0                         | -1 if the wrapped word is negative
        eori.l  #0x80000000,%d0                 | then 0x7fffffff, else 0x80000000
        bra.s   4b
6:      add.l   %d1,%d1
        subx.l  %d1,%d1
        eori.l  #0x80000000,%d1
        bra.s   7b
| 2h past a word (a side near full scale): h back from the wrapped word, then L - h - h and R + h + h.
15:     asr.l   #1,%d2
        eori.l  #0x80000000,%d2                 | the lost sign: the opposite of the wrapped word's
        sub.l   %d2,%d0
        bvs.s   16f
17:     sub.l   %d2,%d0
        bvs.s   18f
19:     add.l   %d2,%d1
        bvs.s   20f
21:     add.l   %d2,%d1
        bvs.s   6b
        bra.s   7b
16:     add.l   %d0,%d0
        subx.l  %d0,%d0
        eori.l  #0x80000000,%d0
        bra.s   17b
18:     add.l   %d0,%d0
        subx.l  %d0,%d0
        eori.l  #0x80000000,%d0
        bra.s   19b
20:     add.l   %d1,%d1
        subx.l  %d1,%d1
        eori.l  #0x80000000,%d1
        bra.s   21b

        .section .rodata
        .align  2
| f = 2 sin(pi fc / 48000) in Q31; fc = 10 x 10^((v - 1) / 85) Hz up to 100 Hz at 86, then 100 x 3^((v - 86) / 41)
| to 300 Hz at 127: 2.7 % a step throughout; 0 is OFF.
shpf_ftab:
        .long   0           | 0: OFF
        .long   2811049    | 1: 10.0 Hz
        .long   2888239    | 2: 10.3 Hz
        .long   2967549    | 3: 10.6 Hz
        .long   3049036    | 4: 10.8 Hz
        .long   3132761    | 5: 11.1 Hz
        .long   3218785    | 6: 11.5 Hz
        .long   3307171    | 7: 11.8 Hz
        .long   3397984    | 8: 12.1 Hz
        .long   3491291    | 9: 12.4 Hz
        .long   3587160    | 10: 12.8 Hz
        .long   3685662    | 11: 13.1 Hz
        .long   3786868    | 12: 13.5 Hz
        .long   3890854    | 13: 13.8 Hz
        .long   3997695    | 14: 14.2 Hz
        .long   4107469    | 15: 14.6 Hz
        .long   4220258    | 16: 15.0 Hz
        .long   4336144    | 17: 15.4 Hz
        .long   4455212    | 18: 15.8 Hz
        .long   4577550    | 19: 16.3 Hz
        .long   4703247    | 20: 16.7 Hz
        .long   4832396    | 21: 17.2 Hz
        .long   4965091    | 22: 17.7 Hz
        .long   5101430    | 23: 18.1 Hz
        .long   5241512    | 24: 18.6 Hz
        .long   5385442    | 25: 19.2 Hz
        .long   5533323    | 26: 19.7 Hz
        .long   5685265    | 27: 20.2 Hz
        .long   5841379    | 28: 20.8 Hz
        .long   6001781    | 29: 21.4 Hz
        .long   6166586    | 30: 21.9 Hz
        .long   6335918    | 31: 22.5 Hz
        .long   6509898    | 32: 23.2 Hz
        .long   6688657    | 33: 23.8 Hz
        .long   6872324    | 34: 24.4 Hz
        .long   7061034    | 35: 25.1 Hz
        .long   7254926    | 36: 25.8 Hz
        .long   7454142    | 37: 26.5 Hz
        .long   7658829    | 38: 27.2 Hz
        .long   7869136    | 39: 28.0 Hz
        .long   8085219    | 40: 28.8 Hz
        .long   8307234    | 41: 29.6 Hz
        .long   8535346    | 42: 30.4 Hz
        .long   8769722    | 43: 31.2 Hz
        .long   9010534    | 44: 32.1 Hz
        .long   9257958    | 45: 32.9 Hz
        .long   9512177    | 46: 33.8 Hz
        .long   9773376    | 47: 34.8 Hz
        .long   10041747   | 48: 35.7 Hz
        .long   10317488   | 49: 36.7 Hz
        .long   10600800   | 50: 37.7 Hz
        .long   10891892   | 51: 38.7 Hz
        .long   11190977   | 52: 39.8 Hz
        .long   11498275   | 53: 40.9 Hz
        .long   11814011   | 54: 42.0 Hz
        .long   12138417   | 55: 43.2 Hz
        .long   12471730   | 56: 44.4 Hz
        .long   12814197   | 57: 45.6 Hz
        .long   13166067   | 58: 46.8 Hz
        .long   13527599   | 59: 48.1 Hz
        .long   13899059   | 60: 49.4 Hz
        .long   14280718   | 61: 50.8 Hz
        .long   14672858   | 62: 52.2 Hz
        .long   15075765   | 63: 53.6 Hz
        .long   15489736   | 64: 55.1 Hz
        .long   15915075   | 65: 56.6 Hz
        .long   16352092   | 66: 58.2 Hz
        .long   16801110   | 67: 59.8 Hz
        .long   17262457   | 68: 61.4 Hz
        .long   17736473   | 69: 63.1 Hz
        .long   18223505   | 70: 64.8 Hz
        .long   18723909   | 71: 66.6 Hz
        .long   19238055   | 72: 68.4 Hz
        .long   19766318   | 73: 70.3 Hz
        .long   20309087   | 74: 72.2 Hz
        .long   20866760   | 75: 74.2 Hz
        .long   21439746   | 76: 76.3 Hz
        .long   22028465   | 77: 78.4 Hz
        .long   22633350   | 78: 80.5 Hz
        .long   23254844   | 79: 82.7 Hz
        .long   23893404   | 80: 85.0 Hz
        .long   24549497   | 81: 87.3 Hz
        .long   25223606   | 82: 89.7 Hz
        .long   25916225   | 83: 92.2 Hz
        .long   26627862   | 84: 94.7 Hz
        .long   27359040   | 85: 97.3 Hz
        .long   28110295   | 86: 100.0 Hz
        .long   28873693   | 87: 102.7 Hz
        .long   29657822   | 88: 105.5 Hz
        .long   30463245   | 89: 108.4 Hz
        .long   31290541   | 90: 111.3 Hz
        .long   32140303   | 91: 114.3 Hz
        .long   33013141   | 92: 117.4 Hz
        .long   33909682   | 93: 120.6 Hz
        .long   34830569   | 94: 123.9 Hz
        .long   35776463   | 95: 127.3 Hz
        .long   36748045   | 96: 130.7 Hz
        .long   37746010   | 97: 134.3 Hz
        .long   38771075   | 98: 137.9 Hz
        .long   39823976   | 99: 141.7 Hz
        .long   40905470   | 100: 145.5 Hz
        .long   42016331   | 101: 149.5 Hz
        .long   43157358   | 102: 153.5 Hz
        .long   44329369   | 103: 157.7 Hz
        .long   45533206   | 104: 162.0 Hz
        .long   46769732   | 105: 166.4 Hz
        .long   48039836   | 106: 170.9 Hz
        .long   49344428   | 107: 175.5 Hz
        .long   50684445   | 108: 180.3 Hz
        .long   52060849   | 109: 185.2 Hz
        .long   53474627   | 110: 190.2 Hz
        .long   54926794   | 111: 195.4 Hz
        .long   56418392   | 112: 200.7 Hz
        .long   57950491   | 113: 206.2 Hz
        .long   59524191   | 114: 211.8 Hz
        .long   61140620   | 115: 217.5 Hz
        .long   62800938   | 116: 223.4 Hz
        .long   64506338   | 117: 229.5 Hz
        .long   66258041   | 118: 235.7 Hz
        .long   68057305   | 119: 242.1 Hz
        .long   69905420   | 120: 248.7 Hz
        .long   71803712   | 121: 255.4 Hz
        .long   73753543   | 122: 262.4 Hz
        .long   75756310   | 123: 269.5 Hz
        .long   77813451   | 124: 276.8 Hz
        .long   79926441   | 125: 284.3 Hz
        .long   82096794   | 126: 292.1 Hz
        .long   84326067   | 127: 300.0 Hz
