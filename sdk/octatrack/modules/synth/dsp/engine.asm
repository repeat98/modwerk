; FM Synth's oscillators at the per-track source stage (dsp-sites.json site 5, feature 32).
; The operator pair is the DSP study's (sdk/drafts/fm-synth-dsp-study/voice.asm), sample for sample the
; ColdFire's fm_block. send.c writes the record; every note, envelope and phase is the ColdFire's.
;
; The record, 16-bit halves of the ColdFire's longs, w0 and w2 both $464d (stock: a count's and a bounded ring
; position's high halves, so 0 or a small number):
;   w4..  one or two segments: samples, voices | $100 when the first is the mono voice, then 16 words a voice:
;         modulator phase, carrier phase, modulator step, carrier step   32 bits each
;         index << 8 | slot, index step (signed), gain (Q15), gain step << 8 (Q7), feedback, last modulator sample
;   last  the sample (Q14), or $6000 + k: the one slot k ended the previous call with
; A segment is the frame up to a trig, or from it. The two always make 16 samples.
;
; X:$7c00 the sine (Q14), X:$7d00 its slopes << 7: immutable, from the package. X:$7e00 last samples, 8 a track.
; Any track but its own costs b, r4 and x0. Its own replaces the stock source and keeps n4, n5, r2, r3, r7, n2,
; n3, n6, m2, m3 and m7.

fms_entry:
        move    a,x:>$20e               ; the stock instruction under the site
        move    x:>$209,r4
        move    #>$00464d,x0
        move    x:(r4),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        bne     >fms_other
        move    x:(r4+$2),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        beq     >fms_own
fms_other:
        rts
fms_own:
        move    x:>$20b,a               ; the next track's FLEX ring
        add     #>$80,a
        move    a,x:>$20b
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    #>$100,n1
        move    #>$7e30,r0
        clr     a
        do      #$10,fms_zero
        move    a,x:(r0)+
fms_zero:
        nop
        move    #>$7e30,r0
        move    r0,x:>$7e2e
        move    #>$10,x0
        move    x0,x:>$7e2f
        lua     (r4+$4),r4
        move    #>$7e20,r5
fms_segment:
        move    x:(r4)+,a
        and     #>$1f,a
        move    a1,a
        tst     a
        beq     >fms_mixed
        move    a1,n7
        move    x:>$7e2f,b
        sub     a,b
        blt     >fms_mixed              ; more than the frame: not a record of ours
        move    b1,x:>$7e2f
        move    #>$ffffff,y0
        move    x:(r4)+,x0
        jclr    #$8,x0,fms_poly
        move    #>$fffffe,y0            ; the mono kernel multiplies by gain >> 1
fms_poly:
        move    x0,a
        and     #>$7,a
        move    a1,a
        tst     a
        beq     >fms_quiet
        do      a,fms_voices
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x:(r5)
        move    b0,x:(r5+$1)
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x:(r5+$2)
        move    b0,x:(r5+$3)
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x:(r5+$7)
        move    b0,x:(r5+$8)
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x:(r5+$9)
        move    b0,x:(r5+$a)
        clr     b       x:(r4)+,x0
        move    x:(r4),b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x:(r5+$4)
        move    x:(r4)+,a               ; the slot
        and     #>$7,a
        move    x:>$418,b
        asr     #$2,b,b
        move    b1,x1
        add     x1,a
        add     #>$7e00,a
        move    a1,x:(r5+$d)
        move    x:(r4)+,a
        asl     #$8,a,a
        move    a1,a
        asr     #$8,a,a
        move    a1,x:(r5+$b)
        move    x:(r4)+,a
        and     #>$ffff,a
        asl     #$7,a,a
        move    a1,x:(r5+$6)
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        move    b1,x1                   ; the gain step
        move    x:(r4)+,a
        and     #>$ffff,a
        move    a1,x:(r5+$c)
        move    x:(r4)+,a
        and     #>$ffff,a
        move    a1,a
        sub     #>$6000,a
        blt     >fms_load
        cmp     #>$8,a
        bge     >fms_load
        add     #>$7e00,a
        move    x:>$418,b
        asr     #$2,b,b
        move    b1,x0
        add     x0,a
        move    a1,r1
        nop
        move    x:(r1),x0
        bra     >fms_seeded
fms_load:
        add     #>$6000,a
        asl     #$8,a,a
        move    a1,a
        asr     #$8,a,a
        move    a1,x0
fms_seeded:
        move    x:>$7e2e,r0
        lua     (r5+$4),r6
        do      n7,fms_samples

; n1 steps from a sine to its slope. The modulator's offset is its last sample times the feedback.
        move    x:(r5+$c),y1
        mpy     x0,y1,b x:(r5),a
        asl     #$f,b,b
        move    x:(r5+$1),a0
        add     a,b
        move    b1,y1
        move    x:(r5+$7),b
        move    x:(r5+$8),b0
        add     b,a     y1,b
        move    a1,x:(r5)
        move    a0,x:(r5+$1)
        move    y1,a
        lsr     #$10,a
        or      #>$7c00,a
        move    a1,r1
        and     #>$ffff,b
        move    b1,y1
        move    x:(r1)+n1,a
        move    x:(r1),x0
; r6 walks index, last, gain. Each ramp steps before the sample it shapes; the parallel moves read old values.
        mac     x0,y1,a x:(r6),b
        move    x:(r5+$b),y1
        add     y1,b    a1,x0
        move    b1,x:(r6)+
        move    b1,y1
        mpy     x0,y1,b x0,x:(r6)+
        asl     #$f,b,b
        move    x:(r5+$2),a
        move    x:(r5+$3),a0
        add     a,b
        move    b1,y1
        move    x:(r5+$9),b
        move    x:(r5+$a),b0
        add     b,a     y1,b
        move    a1,x:(r5+$2)
        move    a0,x:(r5+$3)
        move    y1,a
        lsr     #$10,a
        or      #>$7c00,a
        move    a1,r1
        and     #>$ffff,b
        move    b1,y1
        move    x:(r1)+n1,a
        move    x:(r1),x0
        mac     x0,y1,a x:(r6),b
        add     x1,b    a1,x0
        move    b1,x:(r6)-
        asr     #$7,b,b
        and     y0,b
        move    b1,y1
        mpy     x0,y1,a x:(r0),b
        asl     #$e,a,a
        add     b,a     x:(r6)-,x0
        move    a1,x:(r0)+
fms_samples:
        nop
        move    x:(r5+$d),r1
        move    #>$ffffff,y0            ; only the first voice can be the mono one
        move    x0,x:(r1)
fms_voices:
        nop
fms_quiet:
        move    x:>$7e2e,a
        move    n7,x0
        add     x0,a
        move    a1,x:>$7e2e
        move    x:>$7e2f,a
        tst     a
        beq     >fms_mixed
        jmp     fms_segment

fms_mixed:
        move    #>$7e30,r1
        move    #$0,r0
        do      #$10,fms_wrote
        move    x:(r1)+,a
        asr     a
        and     #>$ffff00,a
        move    a1,x:(r0)+
        move    a1,x:(r0)+
fms_wrote:
        nop
        move    ssh,x0                  ; drop the chain's return: the stock source is replaced
        jmp     @CONT@
