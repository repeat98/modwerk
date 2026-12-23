; Tape Echo 0.2.1. Jannik Aßfalg, MIT. FX2, 44.1 kHz.
; X:(r7+offset), all offsets hex. Y words are private to the FX2 slot.
; 00 age, 01 near pair index, 02..09 biquads, 0a/b record FIR,
; 0c FIR pointer, 0d phase mod 12, 0e far pair index, 0f hiss state,
; 10..1a wow and flutter, 1b/c near/far bases, 1d/e pair carries, 1f scratch,
; 20 delay Q5, 21 old delay, 22 crossfade left, 23 target, 24 sync,
; 25 started, 26 motor Q9, 27 P base, 28..30 gains and tone, 31..39 targets,
; 3a..3f control scratch, 40 previous sync, 41 valid tempo, 42..44 tap scratch, 45 ramp flag.
; 5376 near pairs + 10368 archive pairs + 64 FIR words = 15808.
; 46..82 decimation coefficients, copied from P at init for parallel X and Y reads.
; All DO endpoints are exclusive. r6 and r7 are never advanced.
init:
; The stock dispatcher carries the effect ID through init in r1. Use r4/r5 only.
        move #>$ffffff,m4
        move #>$ffffff,m5
        move r7,r5
        clr a
        do #70,>zdone
        move a,x:(r5)+
zdone:
        nop
        move x:>$213,r4
        nop
        move x:(r4),b
        move b1,x:(r7+$1b)
        add #>5376,b
        move b1,x:(r7+$1c)
        add #>10368,b
        move b1,x:(r7+$0c)
        move b1,r5
; Silence the FIR and negative-time interpolation guard at either wrap.
        move x:(r7+$1b),r4
        do #64,>firzero
        move a,y:(r5)+
firzero:
        nop
        move x:(r7+$1c),r5
        move #>5372,n4
        move #>10364,n5
        nop
        move (r4)+n4
        move (r5)+n5
        nop
        do #4,>edgezero
        move a,y:(r4)+
        move a,y:(r5)+
edgezero:
        nop
        move #>$fab1e0,r5
        move r5,a
        add #>931,a
        move a1,r5
        move r7,a
        add #>70,a
        move a1,r4
        do #61,>firtable
        move p:(r5)+,x0
        move x0,x:(r4)+
firtable:
        nop
        move #>2937242,x0
        move x0,x:(r7+$11)
        move #>13,x0
        move x0,x:(r7+$19)
        move #>973915,x0
        move x0,x:(r7+$12)
        move x0,x:(r7+$13)
        move #>2880,x0
        move x0,x:(r7+$41)
        rts

proc:
        move x:(r7+$1b),a
        move #>$4000,x0
        cmp x0,a
        blt dryexit
        move #>$ffffff,m1
        move #>$ffffff,m2
        move #>$3f,m3
        move #>$ffffff,m4
        move #>$ffffff,m5
        move x:(r7+$0c),r3
        move #>1,n0
; The base moves running code to pack it and init does not rerun, so the
; table address is only good for this call.
        move #>$fab1e0,x1
        move x1,x:(r7+$27)

; TIME is the first FX2 word. Q5 covers 132300 samples without sign wrap.
        move x:(r6+$04),a
        and #>$10000,a
        move a1,x:(r7+$24)
        bne beat
        move x:(r6),a
        and #>$7fffff,a
        lsr #5,a
        add #>65536,a
        bra havegoal
beat:
        move x:(r6+$13),a
        and #>$ffff00,a
        lsr #8,a
        move a1,x0
        move x0,a
        move #>720,y0
        cmp y0,a
        blt tempook
        move #>7200,y0
        cmp y0,a
        bgt tempook
        move a1,x:(r7+$41)
tempook:
        move x:(r6),a
        and #>$7fffff,a
        move a1,x0
        move #>12,y1
        mpy x0,y1,a
        add x1,a
        add #>919,a
        move a1,r1
        move #>1323000,y1
        move p:(r1),x0
        mpy x0,y1,a
        asl #5,a,a
        move x:(r7+$41),x0
        bsr divide
        move x0,a
havegoal:
        move a1,x:(r7+$23)
        move x:(r7+$25),b
        tst b
        bne running
        move a1,x:(r7+$20)
        asl #4,a,a
        move a1,x:(r7+$26)
        bra setmode
running:
        move x:(r7+$22),b
        tst b
        bne voice
        move x:(r7+$24),b
        move x:(r7+$40),x0
        add x0,b
        beq setmode
        move x:(r7+$20),x0
        cmp x0,a
        beq setmode
        move x0,x:(r7+$21)
        move a1,x:(r7+$20)
        asl #4,a,a
        move a1,x:(r7+$26)
        move #>512,x0
        move x0,x:(r7+$22)
setmode:
        move x:(r7+$24),x0
        move x0,x:(r7+$40)
voice:
; Feedback and the original high-feedback MIX taper are independent.
        move x:(r6+$01),a
        and #>$7f0000,a
        lsr #16,a
        move a1,y0
        add #>642,a
        add x1,a
        move a1,r1
        move y0,a
        move p:(r1),x0
        move x0,x:(r7+$33)
        sub #>64,a
        move #>0,x0
        cmp x0,a #>20,y0
        tlt x0,a
        cmp y0,a
        tgt y0,a
        add #>898,a
        add x1,a
        move a1,r1
        move x:(r6+$05),a
        move p:(r1),y1
        and #>$7f0000,a
        lsr #16,a
        move a1,x0
        add #>770,a
        add x1,a
        move a1,r1
        move x0,b
        lsl #16,b
        move p:(r1),a
        move #>$400000,y0
        cmp y0,b
        tgt y0,b
        move a1,y0
        sub y0,b
        move b1,y0
        move x0,b
        move y0,x0
        mac x0,y1,a
        move a,x:(r7+$31)
; Dry fader at unity through 64. 133153 = ceil(2^23 / 63).
        neg b
        add #>127,b
        move b1,x0
        move #>133153,y1
        mpy x0,y1,a
        asl #23,a,a
        move a,x:(r7+$32)
; Modulation depth in Q15 samples. Mask the sign bit of every dial.
        move x:(r6+$02),a
        and #>$7fffff,a
        move a1,x0
        move #>5251006,y1
        mpy x0,y1,a
        move a,x:(r7+$35)
        move x:(r6+$03),a
        and #>$7fffff,a
        move a1,b
        lsr #16,a
        add #>1424,a
        add x1,a
        move a1,r1
        lsr #6,b
        move p:(r1),y1
        move y1,x:(r7+$34)
        add #>32768,b
        move b1,y1
        mpy x0,y1,a
        move a,x:(r7+$36)

; Folded lowpass. Speed is 17640/delay, indexed in half units.
        move x:(r7+$20),x0
        move x0,a
        move #>70560,y0
        cmp y0,a
        tlt y0,a
        move a1,x0
        move #>17640,a
        asl #2,a,a
        bsr divide
; (17640 * 2^25) / (delay * 32) = speed in Q20
        move x0,a
        sub #>1048576,a
        move #>0,x0
        cmp x0,a
        tlt x0,a
        move a1,b
        and #>$7ffff,a
        lsl #4,a
        move a1,x:(r7+$3a)
        lsr #19,b
        move b1,y0
        add y0,b
        add y0,b
        move x:(r6+$03),a
        and #>$7fffff,a
        move a1,y0
        and #>$fffff,a
        lsl #3,a
        move a1,x:(r7+$3b)
        move y0,a
        lsr #20,a
        move a1,y0
        lsl #1,a
        add y0,a
        lsl #4,a
        move a1,y0
        add y0,b
        add x1,b
        add #>992,b
        move b1,r4
        add #>48,b
        move b1,r5
        move #>3,n4
        move #>3,n5
        lua (r7+$37),r2
        move x:(r7+$3a),y1
        do #3,>tonedone
        move p:(r4+n4),b
        move p:(r4)+,a
        sub a,b
        move b1,x0
        mac x0,y1,a
        move a,y0
        move p:(r5+n5),b
        move p:(r5)+,a
        sub a,b
        move b1,x0
        mac x0,y1,a
        sub y0,a
        move a1,x0
        move x:(r7+$3b),y1
        move y0,a
        mac x0,y1,a
        move x:(r7+$3a),y1
        move a,x:(r2)+
tonedone:
        nop
; First call starts settled. Tone and oscillator amplitudes track at block rate.
        move x:(r7+$25),a
        tst a
        bne slew
        move #>1,x0
        move x0,x:(r7+$25)
        lua (r7+$31),r4
        lua (r7+$28),r5
        nop
        do #9,>copyinit
        move x:(r4)+,x0
        move x0,x:(r5)+
copyinit:
        nop
        bra play
slew:
        lua (r7+$35),r4
        lua (r7+$2c),r5
        nop
        do #5,>smoothed
        move x:(r4)+,a
        move x:(r5),x0
        sub x0,a
        asr #4,a,a
        add x0,a
        move a,x:(r5)+
smoothed:
        nop
play:
; Compute four slopes once per call. Advance each sample and skip the
; ramps once settled. Land exactly on the target within the last 31 LSB.
        lua (r7+$31),r4
        lua (r7+$28),r5
        lua (r7+$3c),r2
        clr b
        do #4,>slopes
        move x:(r4)+,a
        move x:(r5),x0
        sub x0,a
        abs a a,x1
        move #>32,y0
        cmp y0,a
        bge wide
        move x1,a
        add x0,a
        move a,x:(r5)
        clr a
        bra stepgain
wide:
        asr #5,a,a
        move a1,y0
        move x1,a
        tst a y0,a
        bge stepgain
        neg a
stepgain:
        move (r5)+
        move a1,x:(r2)+
        abs a
        move a1,x0
        or x0,b
slopes:
        nop
        move b1,x:(r7+$45)
        do n7,>lapend
        move x:(r7+$45),a
        tst a
        beq nolevel
        move x:(r7+$28),a
        move x:(r7+$3c),x0
        add x0,a
        move a1,x:(r7+$28)
        move x:(r7+$29),a
        move x:(r7+$3d),x0
        add x0,a
        move a1,x:(r7+$29)
        move x:(r7+$2a),a
        move x:(r7+$3e),x0
        add x0,a
        move a1,x:(r7+$2a)
        move x:(r7+$2b),a
        move x:(r7+$3f),x0
        add x0,a
        move a1,x:(r7+$2b)
nolevel:
; 1/1024 motor slew, bounded to 1/8 sample per sample.
; A mode change queued during a crossfade waits until both heads are free.
        move x:(r7+$22),a
        move x:(r7+$40),x0
        add x0,a
        bne motorend
        move x:(r7+$23),a
        asl #4,a,a
        move x:(r7+$26),x0
        sub x0,a
        beq motorend
        blt errneg
        add #>1023,a
errneg:
        asr #10,a,a
        move #>64,y0
        cmp y0,a #>-64,y1
        tgt y0,a
        cmp y1,a
        tlt y1,a
        add x0,a
        move a1,x:(r7+$26)
        asr #4,a,a
        move a1,x:(r7+$20)
motorend:

; Oscillators at 1/16, linearly interpolated position ramp at audio rate.
        move x:(r7+$14),a
        tst a
        bne skipmod
        move x:(r7+$18),a
        add #>77913,a
        move a1,x0
        and #>$f,a
        move a1,x:(r7+$18)
        move x0,a
        lsr #4,a
        move x:(r7+$10),x0
        add x0,a
        move a1,x:(r7+$10)
        move x:(r7+$13),a
        move x:(r7+$12),x0
        sub x0,a
        bge ratepos
        add #>15,a
ratepos:
        asr #4,a,a
        add x0,a
        move a1,x:(r7+$12)
        move a1,x0
        move x:(r7+$19),a
        add x0,a
        move a1,x0
        and #>$f,a
        move a1,x:(r7+$19)
        move x0,a
        lsr #4,a
        move a1,y0
        move x:(r7+$11),x0
        add x0,a
        move a1,x:(r7+$11)
        lsr a
        move a1,x0
        move x0,a
        move y0,b
        lsr b
        move b1,x0
        cmp x0,a
        bge noflut
        move x:(r7+$1a),a
        add #>514,a
        move x:(r7+$27),x0
        add x0,a
        move a1,r1
        move x:(r7+$1a),a
        add #>1,a
        and #>$7f,a
        move a1,x:(r7+$1a)
        move p:(r1),x0
        move x0,x:(r7+$13)
noflut:

        move x:(r7+$10),a
        move a1,b
        lsr #16,a
        add #>257,a
        move x:(r7+$27),x0
        add x0,a
        move a1,r1
        and #>$ffff,b
        lsl #7,b
        move b1,y1
        move p:(r1)+,a
        move p:(r1),b
        sub a,b
        move b,x0
        mac x0,y1,a
        move a,x0
        move x:(r7+$2c),y1
        mpy x0,y1,a

        move a,x:(r7+$15)

        move x:(r7+$11),a
        move a1,b
        lsr #16,a
        add #>257,a
        move x:(r7+$27),x0
        add x0,a
        move a1,r1
        and #>$ffff,b
        lsl #7,b
        move b1,y1
        move p:(r1)+,a
        move p:(r1),b
        sub a,b
        move b,x0
        mac x0,y1,a
        move a,x0
        move x:(r7+$2d),y1
        mpy x0,y1,a

        move x:(r7+$15),x0
        add x0,a
        move x:(r7+$16),x0
        sub x0,a
        asr #4,a,a
        move x:(r7+$17),b
        add #>64,b
        move b1,x0
        cmp x0,a
        tgt x0,a
        sub #>128,b
        move b1,x0
        cmp x0,a
        tlt x0,a
        move a1,x:(r7+$17)
        clr a
skipmod:
        add #>1,a
        and #>$f,a
        move a1,x:(r7+$14)
        move x:(r7+$16),a
        move x:(r7+$17),x0
        add x0,a
        move a1,x:(r7+$16)
        move x:(r7+$20),a
        bsr readtap
        move x:(r7+$22),b
        tst b
        beq filtered
        move a,x:(r7+$1f)
        sub #>1,b
        move b1,x:(r7+$22)
        lsl #14,b
        move b1,x:(r7+$42)
        move x:(r7+$21),a
        bsr readtap
        move x:(r7+$1f),y0
        sub y0,a
        move a1,x0
        move y0,a
        move x:(r7+$42),y1
        mac x0,y1,a
filtered:
; HP and LP. Q3.21 samples, Q1.23 coefficients. Carry low bits on both sections.
        move a,x1
        lua (r7+$02),r5
        move x:(r7+$04),a
        move x:(r7+$08),a0
        move #>$7e31de,y1
        move x1,x0
        mac x0,y1,a x:(r5),x0
        mac -x0,y1,a x1,x:(r5)+
        mac -x0,y1,a x:(r5),y0
        move x0,x:(r5)+
        move y0,x0
        mac x0,y1,a
        move #>$7c600d,y1
        move x:(r5)+,x0
        mac x0,y1,a x:(r5)-,y0
        move #>$839894,y1
        move y0,x0
        mac x0,y1,a
        move x:(r5),x0
        move a0,x:(r7+$08)
        move a,x1
        move x:(r7+$06),b
        move x:(r7+$09),b0
        move x:(r7+$2e),y1
        move x1,x:(r5)+
        mac x0,y1,b x0,x:(r5)+
        mac x0,y1,b x1,x0
        mac x0,y1,b y0,x0
        mac x0,y1,b x:(r5)+,x0
        move x:(r7+$2f),y1
        mac x0,y1,b x:(r5),y0
        move x:(r7+$30),y1
        move x0,x:(r5)-
        move y0,x0
        mac x0,y1,b
        move b0,x:(r7+$09)
        move b,x:(r5)
; Mono drive and feedback
        move b,x0
        move x:(r7+$2a),y1
        mpy x0,y1,a
        mac x0,y1,a #>1664525,y1
; 24-bit noise inside the feedback loop.
        move x:(r7+$0f),x0
        mpy x0,y1,b
        asr b
        move b0,b
        add #>$6ef35f,b
        move b1,x:(r7+$0f)
        move b1,x0
        move x:(r7+$2b),y1
        mac x0,y1,a #>$05f8d5,y1
        move x:(r0),x0
        mac x0,y1,a x:(r0+n0),x0
        mac x0,y1,a
; Record FIR [1,6,1]/8 and interpolated odd-symmetric transfer curve
        move a,x1
        move x1,a
        move x:(r7+$0b),x0
        add x0,a
        move x:(r7+$0a),x0
        sub x0,a
        sub x0,a
        asr #3,a,a
        add x0,a
        move x0,x:(r7+$0b)
        move x1,x:(r7+$0a)
        move a,x1
        abs a
        move a,x0
        move x0,a
        move x0,b
        lsr #15,a
        move x:(r7+$27),x0
        add x0,a
        move a1,r1
        and #>$7fff,b
        lsl #8,b
        move b1,y1
        move p:(r1)+,a
        move p:(r1),b
        sub a,b
        move b,x0
        mac x0,y1,a
        move x1,b
        tst b
        bpl pluscur
        neg a
pluscur:
; Store two full-rate samples per word. Each pair shares a four-bit
; exponent. The older end of this ring is always streaming into the
; sixfold decimator, even while the audible head is reading nearby.
        move x:(r7+$0d),b
        jclr #0,b1,even
        move x:(r7+$1d),b
        bsr pack
        move a1,x0
        move x:(r7+$01),a
        move x:(r7+$1b),y0
        add y0,a
        move a1,r4
        sub y0,a #>5376,y0
        add #>1,a
        cmp y0,a x0,y:(r4)
        move #>0,y0
        tge y0,a
        move a1,x:(r7+$01)
        bra advance
even:
        move a1,x:(r7+$1d)
        move x:(r7+$00),a
        move #>10656,x0
        cmp x0,a
        blt virgin
        move x:(r7+$01),a
        add #>48,a
        move #>5376,x0
        cmp x0,a
        blt aged
        sub x0,a
aged:
        move x:(r7+$1b),x0
        add x0,a
        move a1,r1
        nop
        move y:(r1),a
        bsr expandpair
        bra fifo
virgin:
        clr a
        clr b
fifo:
        move a,y:(r3)+
        move b,y:(r3)
        move x:(r7+$0d),a
        tst a #>6,x0
        beq decimate
        cmp x0,a
        beq decimate
        move (r3)+
        bra advance
decimate:
        move r7,a
        add #>70,a
        move a1,r4
        clr a
        move x:(r4)+,x0 y:(r3)-,y1
        do #60,>firend
        mac x0,y1,a x:(r4)+,x0 y:(r3)-,y1
firend:
        nop
        mac x0,y1,a
        move #>62,n3
        move x:(r7+$0d),b
        move (r3)+n3
        tst b
        beq firstfar
        move x:(r7+$1e),b
        bsr pack
        move a1,x0
        move x:(r7+$0e),a
        move x:(r7+$1c),y0
        add y0,a
        move a1,r4
        sub y0,a #>10368,y0
        add #>1,a
        move x0,y:(r4)
        cmp y0,a #>0,x0
        tge x0,a
        move a1,x:(r7+$0e)
        bra advance
firstfar:
        move a,x:(r7+$1e)
advance:
        move x:(r7+$0d),a
        add #>1,a
        move #>12,y0
        cmp y0,a #>0,x0
        tge x0,a
        move a1,x:(r7+$0d)
        move x:(r7+$00),a
        add #>1,a
        move #>135168,y0
        cmp y0,a
        tgt y0,a
        move a1,x:(r7+$00)
; The old dry law is unchanged. Double the Q1.23 wet coefficient AFTER
; recording, so the extra gain cannot feed the self-oscillating loop.
        move x:(r7+$28),a
        tst a a,y1
        bne blend
        move x:(r7+$29),a
        move #>$7fffff,x0
        cmp x0,a
        bne blend
        move (r0)+
        move (r0)+
        bra last
blend:
        move x:(r7+$06),x0
        mpy x0,y1,a
        mpy x0,y1,b
        asl #3,a,a
        asl #3,b,b
        move x:(r7+$29),y1
        move x:(r0),x0
        mac x0,y1,a x:(r0+n0),x0
        mac x0,y1,b a,x:(r0)+
        move b,x:(r0)+
last:
        nop
lapend:
        nop
        move r3,x:(r7+$0c)
        move #>$ffffff,m3
dryexit:
        rts

; A is the second sample, B the first. Make the exponent from the
; larger magnitude, allowing for rounding to a signed 10-bit mantissa.
pack:
        move a,x0
        abs a b,y0
        abs b
        move b,x1
        cmp x1,a
        tlt x1,a
        move a,x1
        asr #8,a,a
        add x1,a
        add #>1,a
        clb a,b
        add #>14,b
        move #>0,x1
        cmp x1,b
        tlt x1,b
        neg b b,x1
        add #>14,b
        lsl #20,b
        move x0,a
        asr x1,a,a
        rnd a
        and #>$3ff,a
        lsl #10,a
        move a1,x0
        or x0,b y0,a
        asr x1,a,a
        rnd a
        and #>$3ff,a
        move b1,x0
        or x0,a
        rts

; D in A is a positive delay in samples * 32. Add wow in Q15.
; Relative offsets are computed in pairs. Pairs are kept intact when
; selecting between FREE and BEAT. Both taps can run during a crossfade.
readtap:
        move a1,x0
        move x:(r7+$16),b
        asr #10,b,b
        move b1,y0
        add y0,a #>342784,x1
        cmp x1,a a,y0
        bge distant
        move x:(r7+$00),b
        asl #5,b,b
        add #>64,b
        cmp y0,b
        blt emptytap
        move x0,b
        asl #10,b,b
        move x:(r7+$16),x0
        add x0,b
        move x:(r7+$0d),a
        and #>1,a
        lsl #15,a
        sub b,a
        move x:(r7+$01),x0
        move #>5376,y0
        move x:(r7+$1b),y1
        bra address
distant:
; A decimated sample written at N mod 6 = 0 represents N - 10685.
; After phase 6 the write index already points at the following pair.
        move x:(r7+$00),b
        asl #5,b,b
        add #>1536,b
        cmp y0,b
        blt emptytap
        move x:(r7+$0d),b
        move #>7,x0
        cmp x0,b
        blt farphase
        sub #>12,b
farphase:
        asl #5,b,b
        add #>341920,b
        sub y0,b #>1398101,y1
        move b1,x0
        mpy x0,y1,a
        asl #10,a,a
        move x:(r7+$0e),x0
        move #>10368,y0
        move x:(r7+$1c),y1
address:
        move a1,b
        asr #16,a,a
        add x0,a
        bge nowrap
        add y0,a
nowrap:
; Bit 15 alone picks the half of the pair. Bit 23 is part of the pair index, not a sign.
        add y1,a b,x0
        move a1,r1
        and #>$7fff,b
        lsl #8,b
        move b1,x:(r7+$43)
        move y:(r1)+,a
        jset #15,x0,nextword
        bsr expandpair
        bra interpolate
nextword:
        move r1,b
        sub y1,b
        cmp y0,b
        bne notedge
        move y1,r1
notedge:
        move a1,b
        lsr #20,b
        move b1,x1
        lsl #4,a
        move a1,x0
        move x0,a
        asr x1,a,a
        move a1,y0
        move y:(r1),b
        move b1,a
        lsr #20,a
        move a1,x1
        lsl #14,b
        move b1,x0
        move x0,b
        asr x1,b,b
        move y0,a
interpolate:
        sub a,b
        move b1,x0
        move x:(r7+$43),y1
        mac x0,y1,a
        rts

emptytap:
        clr a
        rts

divide:
        andi #$fe,ccr
        do #24,>divdone
        div x0,a
divdone:
        move a0,x0
        rts

; A is an encoded pair, output A = first, B = second.
expandpair:
        move a1,b
        lsr #20,b
        move b1,x1
        move a1,b
        lsl #14,a
        lsl #4,b
        move a1,x0
        move b1,y0
        move x0,a
        move y0,b
        asr x1,a,a
        asr x1,b,b
        rts
