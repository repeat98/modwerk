; SPDX-License-Identifier: MIT
; Ungemach at the per-track source stage (dsp-sites.json site 5), with no waveform bank on the DSP.
; The kernels are voice.asm's. send.c sends the two source waves' samples the frame's slice mixes.
;
; The record, 16-bit halves of the ColdFire's longs (the DSP's high byte is noise): w0 and w2 'UG', w1 1 for a fresh
; voice, then voice.asm's packet words 1 and 3..13 at w4, 16..31 at w16 on a pitch update, and the slice's samples:
; 32 of each wave, or the 11 of each that a short mip's cubic reads.
;
; X at $7ef8, 157 words: voice.asm's 69 (r6, r5 = r6+5), the slice's pointers, six saved registers, then
; 20 phases and 20 increments, two words each. Y at $7a5, 1,024 words: the four groups' waveforms.
; P behind the code: a quarter sine, every second point of the bend with the step to the next, widths, start phases.
; Any track but its own costs b, r4 and x0. Its own keeps r2, r3, r7, n0, n2-n6, m2, m3 and m7.
ug_entry:
        move    a,x:>$20e               ; the stock instruction under the site
        move    x:>$209,r4
        move    #>$005547,x0
        move    x:(r4),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        bne     >ug_foreign
        move    x:(r4+$2),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        beq     >ug_mine
ug_foreign:
        rts
ug_mine:
        move    x:>$20b,a               ; the next track's FLEX ring
        add     #>$80,a
        move    a,x:>$20b
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    #>$7ef8,r6
        move    #>$7efd,r5
        move    r2,x:(r5+$42)
        move    r3,x:(r5+$43)
        move    n2,x:(r5+$44)
        move    n3,x:(r5+$45)
        move    m2,x:(r5+$46)
        move    m3,x:(r5+$47)
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    x:(r4+$1),x0
        jclr    #$0,x0,ug_kept
; A fresh voice: its state and waveforms empty, the free phases it starts with.
        move    r6,r1
        clr     a
        do      #$45,ug_erased
        move    a,x:(r1)+
ug_erased:
        nop
        move    #>$7f45,r1
        move    r1,x:(r6)
        move    #>ugt_tables,a
        add     #>$306,a
        move    a1,r2
        do      #$28,ug_seeded
        move    p:(r2)+,x0
        move    x0,x:(r1)+
ug_seeded:
        nop
        clr     a
        do      #$28,ug_still
        move    a,x:(r1)+
ug_still:
        nop
        move    #>$7a5,r1
        move    r1,x:(r5)
        do      #$400,ug_emptied
        move    a,y:(r1)+
ug_emptied:
        nop
ug_kept:
; The words where voice.asm reads them: X:$0-$1f, the frame's output, is free until the end.
        move    #>0,r0
        move    #>$ffff,y0
        lua     (r4+$4),r4
        move    x:(r4)+,b
        and     y0,b
        move    b1,x:(r0+$1)
        move    b1,x1
        lua     (r0+$3),r1
        do      #$b,ug_words
        move    x:(r4)+,b
        and     y0,b
        move    b1,x:(r1)+
ug_words:
        nop
        jclr    #$e,x1,ug_nopitch
        lua     (r0+$10),r1
        do      #$10,ug_tuning
        move    x:(r4)+,b
        and     y0,b
        move    b1,x:(r1)+
ug_tuning:
        nop
ug_nopitch:
        move    r4,x:(r5+$40)
        jclr    #$e,x1,ug_steady
        bsr     >ug_pitch
ug_steady:
        move    x:(r0+$01),a
        and     #>$7e,a
        beq     ug_cached
        bsr     >ug_slice
ug_cached:
        move    x:(r0+$01),a
        lsr     #$c,a
        and     #$3,a
        add     #>ugt_tables,a
        add     #>$302,a
        move    a1,r1
        move    p:(r1),a
        move    a1,x:(r5+$0f)
        move    x:(r0+$08),a
        and     #>$ff,a
        move    a1,x:(r5+$10)
        lua     (r0+$03),r1
        lua     (r5+$14),r2
        do      #$3,ug_scaled
        move    x:(r1)+,a
        asl     #$b,a,a
        move    a1,x:(r2)+
ug_scaled:
        nop
        lua     (r0+$0a),r1
        lua     (r5+$18),r2
        move    x:(r5+$05),x1
; Q12 noise weight 246 shifted to Q23.
        move    #>503808,y1
        do      #$4,ug_dark
        move    x:(r1)+,a
        sub     #>$8000,a
        sub     x1,a
        asr     #$2,a,a
        add     x1,a
        move    a1,x0
        mpy     x0,y1,b         a1,x1
        move    b1,x:(r2)+
        move    b1,x:(r2)+
ug_dark:
        nop
        move    x1,x:(r5+$05)
        lua     (r5+$18),r2
        move    r2,x:(r5+$11)
        lua     (r5+$20),r4
        do      #$8,ug_halves
; With eight half-steps per packet, targets change at steps 3 and 7.
        move    lc,a
        and     #$3,a
        cmp     #$1,a
        bne     ug_ramp
        bsr     >ug_subvoices
ug_ramp:
; FM sine and feedback share one full-precision phase offset.
        move    x:(r6+$01),a
        move    x:(r6+$02),a0
        move    x:(r5-$02),x1
        move    x:(r5-$01),x0
        add     x,a
        move    a1,x:(r6+$01)
        move    a0,x:(r6+$02)
; A quarter of the sine, its index folded.
        lsr     #$e,a
        move    a1,x1
        move    a1,a
        and     #>$1ff,a
        cmp     #>$100,a
        ble     ug_rising
        neg     a
        add     #>$200,a
ug_rising:
        add     #>ugt_tables,a
        move    a1,r1
        move    p:(r1),a
        jclr    #$9,x1,ug_upper
        neg     a
ug_upper:
        move    a1,x0
        move    x:(r0+$06),y1
        mpy     x0,y1,a
        move    x:(r5+$06),x0
        move    x:(r0+$07),y1
        mac     x0,y1,a
        asl     #$10,a,a
        move    a1,y1
        move    a0,y0
        move    x:(r6),r1
        lua     (r1+$28),r2
; The sub ramp keeps both values and steps in quarter samples.
; Each group pipelines the next phase into A while adding the current
; sample to B. L holds X:Y. Store A10 without limiting before adding
; the shared modulation. Read groups 3/3/2 on L and 3/2/3 on R.
        move    x:(r5+$01),b
        move    x:(r5+$03),x0
        add     x0,b
        move    b1,x:(r5+$01)
        asr     #$2,b,b
        move    x:(r5),r3
        do      #$3,ug_run00
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run00:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$3,ug_run01
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run01:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$2,ug_run02
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run02:
        move    b1,x:(r5+$13)
        move    x:(r5+$02),b
        move    x:(r5+$04),x0
        add     x0,b
        move    b1,x:(r5+$02)
        asr     #$2,b,b
        move    x:(r5),r3
        do      #$3,ug_run10
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run10:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$2,ug_run11
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run11:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$3,ug_run12
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        add     y,a
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b
ug_run12:
        nop

; Mid/side width, then noise equally on both channels.
        move    b1,b
        move    x:(r5+$13),a
        sub     b,a             a1,x1
        asr     #$3,a,a
        add     x1,b            a1,x0
        asr     #$3,b,b
        move    b1,b
        move    x:(r5+$0f),y1
        mpy     x0,y1,a
        asl     #$b,a,a
        move    a1,x1
        move    x:(r5+$11),r2
        move    x:(r2)+,x0
        add     x0,b
        move    r2,x:(r5+$11)
        move    b1,a
        sub     x1,b
        move    b1,x:(r5+$12)
        add     x1,a
        lua     (r5+$07),r1
        bsr     >ug_channel
        cmp     x1,a
        tgt     x1,a
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r5+$06)
        bsr     >ug_blockdc
        move    x:(r5+$12),a
        bsr     >ug_channel
        bsr     >ug_blockdc
        lua     (r4+$02),r4
ug_halves:
        nop
        lua     (r5+$20),r4
        move    #>0,r0
        do      #$20,ug_copied
        move    x:(r4)+,a
        move    a1,x:(r0)+
ug_copied:
        nop
        move    x:(r5+$42),r2
        move    x:(r5+$43),r3
        move    x:(r5+$44),n2
        move    x:(r5+$45),n3
        move    x:(r5+$46),m2
        move    x:(r5+$47),m3
        move    ssh,x0                  ; drop the chain's return: the stock source is replaced
        jmp     @CONT@

; One channel. r1 advances across band, low, DC, previous.
ug_channel:
        move    x:(r1+$01),x1
        sub     x1,a            x:(r1),x0
        lua     (r5+$14),r2
        move    x:(r2)+,y1
        mpy     x0,y1,b         x:(r2)+,y1
        mpy     x0,y1,a         a1,x0
        mac     x0,y1,b         x:(r2),y1
        mac     x0,y1,a         x:(r1),x0
        move    a1,y0
        move    b1,a
        asl     a               y0,b
        sub     x0,a            #>$40000,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-262144,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r1)+
        add     x1,b
        move    b1,a
        asl     a
        sub     x1,a
        cmp     x0,a
        tgt     x0,a
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r1)+

; Drive. Truncate both powers separately to Q15 before applying gain.
        move    b1,x0
        move    x:(r5+$10),y1
        mpy     x0,y1,a         #>32767,x1
        asl     #$13,a,a
        cmp     x1,a
        tgt     x1,a
        move    #>-32767,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,b         a1,a
        asl     #$8,b,b
        add     x0,a            b1,x0
        mpy     x0,y1,b
        asl     #$8,b,b
        add     y1,a            b1,x0
        sub     x0,a
        asr     a
        move    a1,x0
        move    x:(r0+$09),y1
        mpy     x0,y1,a
        asl     #$b,a,a
        move    a1,b
        rts
ug_blockdc:
; DC += output - ceil(DC/256). The feedback tap precedes this.
        move    x:(r1),a
        add     a,b             b1,x1
        add     #>$ff,a
        asr     #$8,a,a
        move    a1,x0
        sub     x0,b
        move    b1,x:(r1)+
        asr     #$8,b,b
        move    x1,a
        move    b1,x0
        sub     x0,a
        abs     a               a1,x1
        sub     #>24575,a
        ble     ug_output
; Original bend with linear interpolation in the soft knee.
        move    #>$1ffff,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,b
        lsr     #$7,a
        move    a1,y0
        lsr     #$1,a
        add     #>ugt_tables,a
        add     #>$101,a
        move    a1,r2
        and     #>$7f,b
        asl     #$10,b,b
        move    b1,y1
; A word holds every second point and the step to the next.
        move    p:(r2)+,a
        asr     #$8,a,b
        move    b1,b
        and     #>$ff,a
        jclr    #$0,y0,ug_even
        add     a,b
        move    p:(r2),a
        asr     #$8,a,a
        sub     b,a
ug_even:
        move    a1,x0
        move    b,a
        mac     x0,y1,a
        move    a1,a
        jclr    #$17,x1,ug_posbend
        neg     a
ug_posbend:
        move    a1,x1
ug_output:
        move    x:(r1),b
        add     x1,b            x1,x:(r1)+
        asr     b
        move    b1,b
        asl     #$8,b,b
        move    b1,x:(r4)
        move    x1,a
        asl     #$8,a,a
        move    a1,x:(r4+$02)
        lua     (r4+$01),r4
        rts

; Four interpolated subs on the fourth page, updated twice per packet.
ug_subvoices:
        move    x:(r6),r2
        move    x:(r5),a
        add     #>$300,a
        move    a1,r3
        move    r4,x:(r5+$17)
        lua     (r5+$01),r4
        lua     (r2+$20),r1
        lua     (r1+$28),r2
        do      #$2,ug_subpair
        clr     b
        do      #$2,ug_subread
        move    x:(r1)+,a
        move    x:(r1)-,a0
        move    x:(r2)+,x1
        move    x:(r2)+,x0
        add     x,a
        move    a1,x:(r1)+
        move    a0,x:(r1)+
        move    a1,x1
        lsr     #$10,a
        move    a1,n3
        move    x1,a
        and     #>$fffe,a
        asl     #$7,a,a
        move    a1,y1
        move    y:(r3+n3),x1
        move    n3,a
        add     #$1,a
        and     #>$ff,a
        move    a1,n3
        move    y:(r3+n3),a
        sub     x1,a
        move    a1,x0
        move    x1,a
        mac     x0,y1,a
        move    a1,x0
        add     x0,b
ug_subread:
        nop
        move    b1,x0
        move    #>5871616,y1
        mpy     x0,y1,a
        move    x:(r4),b
        asr     #$2,b,b
        move    b1,x0
        sub     x0,a
        move    a1,x:(r4+$02)
        lua     (r4+$01),r4
ug_subpair:
        nop
        move    x:(r5+$17),r4
        rts

; Slow pitch block. Unpack 16 Q16 deviations, then add a correction
; rounded down at the original 32-bit boundary, before doubling.
; Group triples in scratch hold high, low and g >> 10. For each run,
; (2 * (g >> 10) * delta) << 17 leaves the correction in B1.
; Discard B0, align to Q32, then add g and advance by 2 or 8 samples.
ug_pitch:
        lua     (r0+$14),r1
        lua     (r5+$2c),r2
        do      #$4,ug_unpacked
        clr     b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$c,a
        add     a,b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$8,a
        add     a,b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$4,a
        add     a,b
        sub     #>$400,b
        move    b1,x:(r2)+
ug_unpacked:
        nop
        move    #>-114,a
        move    a1,x:(r2)+
        move    #>75,a
        move    a1,x:(r2)+
        move    #>113,a
        move    a1,x:(r2)+
        move    #>-76,a
        move    a1,x:(r2)+
        move    x:(r0+$10),a
        move    x:(r0+$11),x0
        asl     #$10,a,a
        add     x0,a
        asr     #$8,a,a
        move    a1,x:(r5+$20)
        move    a0,x:(r5+$21)
        asr     #$2,a,b
        move    b1,x0
        move    b1,x:(r5+$22)
        asr     a
        move    a1,x:(r5+$29)
        move    a0,b
        and     #>$ff0000,b
        move    b1,x:(r5+$2a)
        asr     #$2,a,b
        move    b1,x:(r5+$2b)
        move    x:(r0+$12),y1
        mpy     x0,y1,a
        asl     #$f,a,a
        move    a1,x:(r5+$23)
        move    a0,x:(r5+$24)
        asr     #$2,a,b
        move    b1,x:(r5+$25)
        move    x:(r0+$13),y1
        mpy     x0,y1,a
        asl     #$f,a,a
        move    a1,x:(r5+$26)
        move    a0,x:(r5+$27)
        asr     #$2,a,b
        move    b1,x:(r5+$28)
        asl     a
        move    a1,x:(r5-$02)
        move    a0,x:(r5-$01)
        lua     (r5+$2c),r1
        move    x:(r6),r2
        lua     (r2+$28),r2
        move    x:(r5+$20),n2
        move    x:(r5+$21),y0
        move    x:(r5+$22),x0
        do      #$3,ug_tuned0
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned0:
        nop
        move    x:(r5+$23),n2
        move    x:(r5+$24),y0
        move    x:(r5+$25),x0
        do      #$3,ug_tuned1
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned1:
        nop
        move    x:(r5+$26),n2
        move    x:(r5+$27),y0
        move    x:(r5+$28),x0
        do      #$2,ug_tuned2
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned2:
        nop
        move    x:(r5+$20),n2
        move    x:(r5+$21),y0
        move    x:(r5+$22),x0
        do      #$3,ug_tuned3
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned3:
        nop
        move    x:(r5+$23),n2
        move    x:(r5+$24),y0
        move    x:(r5+$25),x0
        do      #$2,ug_tuned4
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned4:
        nop
        move    x:(r5+$26),n2
        move    x:(r5+$27),y0
        move    x:(r5+$28),x0
        do      #$3,ug_tuned5
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned5:
        nop
        move    x:(r5+$29),n2
        move    x:(r5+$2a),y0
        move    x:(r5+$2b),x0
        do      #$4,ug_tuned6
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$3,b,b
        move    b1,x:(r2)+
        move    b0,x:(r2)+
ug_tuned6:
        nop
        rts

; One 32-sample slice a frame while moving, from the two source waves' samples in the record. A short mip's are the
; eleven points its cubic reads, wrapped by the sender.
ug_slice:
        sub     #$2,a
        asl     #$4,a,a
        move    x:(r5),x1
        add     x1,a
        move    a1,r3
        move    x:(r5+$40),r1           ; the samples
        move    x:(r0+$08),a
        and     #>$ff00,a
        asl     #$7,a,a
        move    a1,y1
        move    #>$20,n7
        move    x:(r0+$01),y0
        jclr    #$0,y0,ug_whole
        move    #>$b,n7
        move    r3,x:(r5+$41)
        lua     (r5+$20),r3
ug_whole:
        move    n7,n1
        nop
        lua     (r1)+n1,r2
        do      n7,ug_mixed
        move    x:(r1)+,a
        asl     #$8,a,a
        move    a1,a
        asr     #$8,a,a
        move    x:(r2)+,b
        asl     #$8,b,b
        move    b1,b
        asr     #$8,b,b
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        jset    #$0,y0,ug_tocubic
        move    a1,y:(r3)+
        bra     ug_stored
ug_tocubic:
        move    a1,x:(r3)+
ug_stored:
        nop
ug_mixed:
        nop
        jset    #$0,y0,ug_cubic
        rts
ug_cubic:
        move    x:(r5+$41),r3
        lua     (r5+$20),r4
; rig.py bounds every cubic point before assembly.
        do      #$8,ug_expanded
        move    x:(r4+$01),a
        move    a1,y:(r3)+
        move    #>-589824,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>7274496,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>1900544,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-196608,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$03),r4
        move    a1,y:(r3)+
        move    #>-524288,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>4718592,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>4718592,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-524288,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$03),r4
        move    a1,y:(r3)+
        move    #>-196608,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>1900544,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>7274496,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-589824,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$02),r4
        move    a1,y:(r3)+
ug_expanded:
        nop
        rts

ugt_tables:
        nop
