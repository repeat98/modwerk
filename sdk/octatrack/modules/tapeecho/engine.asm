; Tape Echo 0.2.1. Jannik Aßfalg, MIT. FX2, 44.1 kHz.
; X:(r7+offset), all offsets hex. Y words are private to the FX2 slot.
; 00..1b are read in this order by r2 on every sample. Keep the order.
; 00 event threshold, 01 wow step, 02 delay Q5, 03 old head, 04 crossfade,
; 05/6 HP out and low word, 07/8 LP out and low word, 09/a HP inputs, 0b HP out 2,
; 0c..0e tone, 0f LP out 2, 10/1 feedback step and gain, 12 noise constant,
; 13 hiss state, 14/5 hiss step and gain, 16/7 record FIR, 18/9 wet, 1a/b dry.
; 1c near base, 1d near end = far base, 1e far end, 1f/20 near and far write pointers,
; 21 FIR pointer, 22 phase, 23 age, 24 wow position, 25/6 pair carries, 27 P base,
; 28 old delay, 29 crossfade left, 2a target, 2b sync, 2c started, 2d motor Q9,
; 2e previous sync, 2f valid tempo, 30 motor target, 31/2 modulation depth,
; 33..3b targets, 3c..43 wow and flutter, 44/5 scratch.
; 46..82 decimation coefficients, copied from P at init for parallel X and Y reads.
; 5376 near pairs + 10368 archive pairs + 64 FIR words = 15808.
; Kept in registers during the loop: r5 = (phase + 5) mod 12, n4 = age * 32 + 1536,
; n1 = wow position, n5 = P base, r2 = state walk, r3 = FIR ring.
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
        move b1,x:(r7+$1c)
        move b1,x:(r7+$1f)
        add #>5376,b
        move b1,x:(r7+$1d)
        move b1,x:(r7+$20)
        add #>10368,b
        move b1,x:(r7+$21)
        move b1,x:(r7+$1e)
        move b1,r5
; Silence the FIR and negative-time interpolation guard at either wrap.
        move x:(r7+$1c),r4
        do #64,>firzero
        move a,y:(r5)+
firzero:
        nop
        move x:(r7+$1d),r5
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
        move x0,x:(r7+$3d)
        move #>13,x0
        move x0,x:(r7+$42)
        move #>973915,x0
        move x0,x:(r7+$3e)
        move x0,x:(r7+$3f)
        move #>2880,x0
        move x0,x:(r7+$2f)
        move #>5,x0
        move x0,x:(r7+$22)
        move #>1536,x0
        move x0,x:(r7+$23)
        move #>$dde6be,x0
        move x0,x:(r7+$12)
        rts

proc:
        move x:(r7+$1c),a
        move #>$4000,x0
        cmp x0,a
        blt dryexit
        move #>$ffffff,m1
        move #>$ffffff,m2
        move #>$3f,m3
        move #>$ffffff,m4
        move #>$ffffff,m5
        move x:(r7+$21),r3
        move #>1,n0
; The base moves running code to pack it and init does not rerun, so the
; table address is only good for this call.
        move #>$fab1e0,x1
        move x1,x:(r7+$27)

; TIME is the first FX2 word. Q5 covers 132300 samples without sign wrap.
        move x:(r6+$04),a
        and #>$10000,a
        move a1,x:(r7+$2b)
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
        move a1,x:(r7+$2f)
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
        move x:(r7+$2f),x0
        bsr divide
        move x0,a
havegoal:
        move a1,x:(r7+$2a)
        move x:(r7+$2c),b
        tst b
        bne running
        move a1,x:(r7+$02)
        asl #4,a,a
        move a1,x:(r7+$2d)
        bra setmode
running:
        move x:(r7+$29),b
        tst b
        bne voice
        move x:(r7+$2b),b
        move x:(r7+$2e),x0
        add x0,b
        beq setmode
        move x:(r7+$02),x0
        cmp x0,a
        beq setmode
        move x0,x:(r7+$28)
        move a1,x:(r7+$02)
        asl #4,a,a
        move a1,x:(r7+$2d)
        move #>512,x0
        move x0,x:(r7+$29)
setmode:
        move x:(r7+$2b),x0
        move x0,x:(r7+$2e)
voice:
; BEAT never glides. One word per sample tells whether the heads can move.
        move x:(r7+$2a),a
        asl #4,a,a
        move x:(r7+$2e),b
        move x:(r7+$2d),x0
        tst b
        tne x0,a
        move a1,x:(r7+$30)
        sub x0,a
        move x:(r7+$29),b
        abs a
        add b,a #>32,x0
        beq still
        move #>512,x0
still:
        move x0,x:(r7+$00)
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
        move x0,x:(r7+$38)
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
        move a,x:(r7+$3a)
; Dry fader at unity through 64. 133153 = ceil(2^23 / 63).
        neg b
        add #>127,b
        move b1,x0
        move #>133153,y1
        mpy x0,y1,a
        asl #23,a,a
        move a,x:(r7+$3b)
; Modulation depth in Q15 samples. Mask the sign bit of every dial.
        move x:(r6+$02),a
        and #>$7fffff,a
        move a1,x0
        move #>5251006,y1
        mpy x0,y1,a
        move a,x:(r7+$36)
        move x:(r6+$03),a
        and #>$7fffff,a
        move a1,b
        lsr #16,a
        add #>1424,a
        add x1,a
        move a1,r1
        lsr #6,b
        move p:(r1),y1
        move y1,x:(r7+$39)
        add #>32768,b
        move b1,y1
        mpy x0,y1,a
        move a,x:(r7+$37)

; Folded lowpass. Speed is 17640/delay, indexed in half units.
        move x:(r7+$02),x0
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
        move a1,x:(r7+$44)
        lsr #19,b
        move b1,y0
        add y0,b
        add y0,b
        move x:(r6+$03),a
        and #>$7fffff,a
        move a1,y0
        and #>$fffff,a
        lsl #3,a
        move a1,x:(r7+$45)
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
        add #<48,b
        move b1,r5
        move #>3,n4
        move #>3,n5
        lua (r7+$33),r2
        move x:(r7+$44),y1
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
        move x:(r7+$45),y1
        move y0,a
        mac x0,y1,a
        move x:(r7+$44),y1
        move a,x:(r2)+
tonedone:
        nop
; First call starts settled. Tone and oscillator amplitudes track at block rate.
        move x:(r7+$2c),a
        tst a
        bne slew
        move #>1,x0
        move x0,x:(r7+$2c)
        move x:(r7+$38),x0
        move x0,x:(r7+$11)
        move x:(r7+$39),x0
        move x0,x:(r7+$15)
        move x:(r7+$3a),x0
        move x0,x:(r7+$19)
        move x:(r7+$3b),x0
        move x0,x:(r7+$1b)
        move x:(r7+$36),x0
        move x0,x:(r7+$31)
        move x:(r7+$37),x0
        move x0,x:(r7+$32)
        move x:(r7+$33),x0
        move x0,x:(r7+$0c)
        move x:(r7+$34),x0
        move x0,x:(r7+$0d)
        move x:(r7+$35),x0
        move x0,x:(r7+$0e)
        bra play
slew:
        lua (r7+$36),r4
        lua (r7+$31),r5
        nop
        do #2,>smoothmod
        move x:(r4)+,a
        move x:(r5),x0
        sub x0,a
        asr #4,a,a
        add x0,a
        move a,x:(r5)+
smoothmod:
        nop
        lua (r7+$33),r4
        lua (r7+$0c),r5
        nop
        do #3,>smoothed
        move x:(r4)+,a
        move x:(r5),x0
        sub x0,a
        asr #4,a,a
        add x0,a
        move a,x:(r5)+
smoothed:
        nop
play:
; Four gain steps, a 32nd of the way per sample. Land exactly on the target
; within the last 31 LSB. The gains sit 4, 4 and 2 words apart.
        lua (r7+$38),r4
        lua (r7+$11),r5
        move #>4,n5
        move #>4,n4
        move #>2,n1
        do #4,>slopes
        move x:(r4)+,a
        move x:(r5)-,x0
        sub x0,a
        tfr a,b
        abs b
        asr #5,b,b
        nop
        move b1,x1
        clr b
        sub x1,b
        tst a
        tge x1,b
        add x0,a
        move b1,x:(r5)+
        tst b
        tne x0,a
        nop
        move a,x:(r5)+n5
        move n4,n5
        move n1,n4
slopes:
        nop
; Take back 16 samples at a time once the tape is full. The low bits time the oscillators.
        move x:(r7+$23),a
        move #>4327424,x0
        cmp x0,a
        blt young
        sub #>512,a
young:
        move a1,n4
        move x:(r7+$24),n1
        move x:(r7+$27),n5
        move x:(r7+$22),r5
        move #>11,m5
        move #>28,n2
        move r7,r2
        do n7,>lapend
        move n4,a
        move x:(r2)+,x0
        and #>$1e0,a
        cmp x0,a
        bge usual
; Every 16th sample, or a head that moves.
        tst a
        bne modulated
; Oscillators at 1/16, linearly interpolated position ramp at audio rate.
        move x:(r7+$41),a
        add #>77913,a
        move a1,x0
        and #<$f,a
        move a1,x:(r7+$41)
        move x0,a
        lsr #4,a
        move x:(r7+$3c),x0
        add x0,a
        move a1,x:(r7+$3c)
        move x:(r7+$3f),a
        move x:(r7+$3e),x0
        sub x0,a
        bge ratepos
        add #<15,a
ratepos:
        asr #4,a,a
        add x0,a
        move a1,x:(r7+$3e)
        move a1,x0
        move x:(r7+$42),a
        add x0,a
        move a1,x0
        and #<$f,a
        move a1,x:(r7+$42)
        move x0,a
        lsr #4,a
        move a1,y0
        move x:(r7+$3d),x0
        add x0,a
        move a1,x:(r7+$3d)
        lsr a
        move a1,x0
        move x0,a
        move y0,b
        lsr b
        move b1,x0
        cmp x0,a
        bge noflut
        move x:(r7+$43),a
        add #>514,a
        move x:(r7+$27),x0
        add x0,a
        move a1,r1
        move x:(r7+$43),a
        add #<1,a
        and #>$7f,a
        move a1,x:(r7+$43)
        move p:(r1),x0
        move x0,x:(r7+$3f)
noflut:

        move x:(r7+$3c),a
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
        move x:(r7+$31),y1
        mpy x0,y1,a

        move a,x:(r7+$40)

        move x:(r7+$3d),a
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
        move x:(r7+$32),y1
        mpy x0,y1,a

        move x:(r7+$40),x0
        add x0,a
        move n1,x0
        sub x0,a
        asr #4,a,a
        move x:(r7+$01),b
        add #>64,b
        move b1,x0
        cmp x0,a
        tgt x0,a
        sub #>128,b
        move b1,x0
        cmp x0,a
        tlt x0,a
        move a1,x:(r7+$01)
modulated:
        move x:(r7+$29),b
        tst b
        beq motor
; The old head reads at this sample's wow position.
        sub #<1,b
        nop
        move b1,x:(r7+$29)
        lsl #14,b
        nop
        move b1,x:(r7+$04)
        move n1,a
        move x:(r7+$01),x0
        add x0,a
        move x:(r7+$28),x0
        move a1,n1
        bsr readtap
        move a,x:(r7+$03)
        move n1,a
        move x:(r7+$01),x0
        sub x0,a
        nop
        move a1,n1
        bra usual
motor:
; 1/1024 motor slew, bounded to 1/8 sample per sample.
        move x:(r7+$30),a
        move x:(r7+$2d),x0
        sub x0,a
        beq usual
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
        move a1,x:(r7+$2d)
        asr #4,a,a
        move a1,x:(r7+$02)
usual:
        move x:(r2)+,x0
        move n1,a
        add x0,a x:(r2)+,x0
        nop
        move a1,n1
        bsr readtap
        move a,y0
        move x:(r2)+,a
        sub y0,a x:(r2)+,y1
        tfr y0,b
        move a1,x0
        mac x0,y1,b
; HP and LP. Q3.21 samples, Q1.23 coefficients. Carry low bits on both sections.
        move r2,r1
        move x:(r2)+,a
        move b,x1
        move a,y0
        move x:(r2)+,a0
        move x:(r2)+,b
        move #>$7e31de,y1
        move b,r4
        move x:(r2)+,b0
        mac y1,x1,a x:(r2),x0
        mac -x0,y1,a x1,x:(r2)+
        mac -x0,y1,a x:(r2),x1
        mac y1,x1,a x0,x:(r2)+
        move #>$7c600d,x0
        mac y0,x0,a x:(r2),x1
        move #>$839894,y1
        mac y1,x1,a y0,x:(r2)+
        move x:(r2)+,y1
        mac y1,x1,b a,x0
        mac x0,y1,b a,x:(r1)+
        mac y1,y0,b a0,x:(r1)+
        mac y1,y0,b x:(r2)+,x0
        move r4,y0
        move x:(r2)+,y1
        mac y0,x0,b x:(r2),x1
        mac y1,x1,b y0,x:(r2)+
; Mono drive and feedback
        move x:(r2)+,y1
        move b,x0
        move b,x:(r1)+
        move b0,x:(r1)+
        move x:(r2),a
        add y1,a
        clr b
        move a1,x:(r2)+
        move a1,y1
        mpy x0,y1,a
        mac x0,y1,a x:(r2)+,b0
; 24-bit noise inside the feedback loop. The constant sits doubled in b0.
        move x:(r2),x0
        move #>1664525,y1
        mac x0,y1,b
        asr b
        nop
        move b0,x:(r2)+
        move b0,x0
        move x:(r2)+,y1
        move x:(r2),b
        add y1,b
        nop
        move b1,x:(r2)+
        move b1,y1
        mac x0,y1,a x:(r0)+,x0
        move #>$05f8d5,y1
        mac x0,y1,a x:(r0)-,x0
        mac x0,y1,a x:(r2),x0
; Record FIR [1,6,1]/8 and interpolated odd-symmetric transfer curve
        nop
        move a,x1
        move x1,a
        move x1,x:(r2)+
        sub x0,a x:(r2),y0
        sub x0,a x0,x:(r2)+
        add y0,a
        asr #3,a,a
        add x0,a
        move n5,y0
        move a,x1
        abs a
        nop
        move a,x0
        tfr x0,a
        tfr x0,b
        lsr #15,a
        and #>$7fff,b
        add y0,a
        lsl #8,b
        move a1,r1
        move b1,y1
        move r5,y0
        nop
        move p:(r1)+,a
        move p:(r1),b
        sub a,b
        nop
        move b,x0
        mac x0,y1,a x1,b
        tst b
        bpl pluscur
        neg a
pluscur:
; Store two full-rate samples per word. Each pair shares a four-bit
; exponent. The older end of this ring is always streaming into the
; sixfold decimator, even while the audible head is reading nearby.
        jset #0,y0,even
        move x:(r7+$25),b
        move x:(r7+$1f),r4
        bsr pack
        move a1,x0
        move x0,y:(r4)+
        move x:(r7+$1d),x0
        move r4,a
        move x:(r7+$1c),x1
        cmp x0,a
        tge x1,a
        nop
        move a1,x:(r7+$1f)
        bra advance
even:
        move a1,x:(r7+$25)
        move n4,a
        cmp #>342528,a
        blt virgin
        move x:(r7+$1f),a
        add #<48,a
        move x:(r7+$1d),x0
        cmp x0,a
        blt aged
        sub #>5376,a
aged:
        nop
        move a1,r1
; An encoded pair, output A = first, B = second.
        move y:(r1),x0
        tfr x0,b
        tfr x0,a
        lsr #20,b
        lsl #14,a
        move b1,x1
        move x0,b
        move a1,x0
        lsl #4,b
        tfr x0,a
        move b1,x0
        asr x1,a,a
        tfr x0,b
        asr x1,b,b
        bra fifo
virgin:
        clr a
        clr b
fifo:
        move a,y:(r3)+
        move b,y:(r3)
        move r5,a
        sub #<8,a
        abs a
        cmp #<3,a
        beq decimate
        move (r3)+
        bra advance
decimate:
        move r7,a
        add #>70,a
        nop
        move a1,r4
        clr a
        move x:(r4)+,x0 y:(r3)-,y1
        do #60,>firend
        mac x0,y1,a x:(r4)+,x0 y:(r3)-,y1
firend:
        nop
        mac x0,y1,a
        move #>62,n3
        move r5,b
        sub #<11,b
        move (r3)+n3
        bne firstfar
        move x:(r7+$26),b
        move x:(r7+$20),r4
        bsr pack
        move a1,x0
        move x0,y:(r4)+
        move x:(r7+$1e),x0
        move r4,a
        move x:(r7+$1d),x1
        cmp x0,a
        tge x1,a
        nop
        move a1,x:(r7+$20)
        bra advance
firstfar:
        move a,x:(r7+$26)
advance:
        move n4,a
        move x:(r7+$07),x0
        add #<32,a
        move x:(r2)+,x1
        move a1,n4
; The old dry law is unchanged. Double the Q1.23 wet coefficient AFTER
; recording, so the extra gain cannot feed the self-oscillating loop.
        move x:(r2),a
        add x1,a
        move (r5)+
        move a1,x:(r2)+
        move a1,y1
        mpy x0,y1,a x:(r2)+,x0
        move x:(r2),b
        add x0,b y1,x1
        asl #3,a,a
        move b1,x:(r2)+
        move b1,y1
        tfr x1,b
        tst b
        bne blend
        move y1,b
        move #>$7fffff,x0
        cmp x0,b
        bne blend
        move (r0)+
        move (r0)+
        bra last
blend:
        move x:(r0)+,x0
        tfr a,b x:(r0)-,x1
        mac x0,y1,a
        move x1,x0
        mac x0,y1,b
        move a,x:(r0)+
        move b,x:(r0)+
last:
        move (r2)-n2
lapend:
        nop
        move r3,x:(r7+$21)
        move n4,x:(r7+$23)
        move n1,x:(r7+$24)
        move r5,x:(r7+$22)
        move #>$ffffff,m3
        move #>$ffffff,m5
dryexit:
        rts

; A is the second sample, B the first. Make the exponent from the
; larger magnitude, allowing for rounding to a signed 10-bit mantissa.
pack:
        move a,x0
        abs a b,y0
        abs b
        max a,b
        nop
        move b,x1
        asr #8,b,b
        add x1,b
        add #<1,b
        clb b,a
        add #<14,a
        clr a ifmi
        move a,x1
        neg a
        move a,b
        add #<14,b
        lsl #20,b
        move x0,a
        asr x1,a,a
        rnd a
        and #>$3ff,a
        lsl #10,a
        nop
        move a1,x0
        or x0,b y0,a
        asr x1,a,a
        rnd a
        and #>$3ff,a
        move b1,x0
        or x0,a
        rts

; D in x0 is a positive delay in samples * 32. Wow in n1 is Q15.
; Relative offsets are computed in pairs. Pairs are kept intact when
; selecting between FREE and BEAT. Both taps can run during a crossfade.
readtap:
        move n1,b
        tfr x0,a
        asr #10,b,b
        move #>342784,x1
        add b,a
        cmp x1,a
        move a1,y0
        bge distant
        move n4,b
        sub #>1472,b
        cmp y0,b
        blt emptytap
        move x0,b
        asl #10,b,b
        move n1,x0
        add x0,b
        move r5,a
        add #<1,a
        and #<1,a
        lsl #15,a
        sub b,a
        move x:(r7+$1f),x0
        move #>5376,y0
        move x:(r7+$1c),y1
        bra address
distant:
; A decimated sample written at N mod 6 = 0 represents N - 10685.
; After phase 6 the write index already points at the following pair.
        move n4,b
        cmp y0,b
        blt emptytap
        move r5,b
        asl #5,b,b
        add #>341760,b
        sub y0,b #>1398101,y0
        move x:(r7+$1d),y1
        move b1,x0
        mpy y0,x0,a
        move x:(r7+$20),x0
        asl #10,a,a
        move #>10368,y0
address:
        move a1,x1
        asr #16,a,a
        add x0,a
        cmp y1,a
        bge nowrap
        add y0,a
nowrap:
; Bit 15 alone picks the half of the pair. Bit 23 is part of the pair index, not a sign.
        move x1,b
        move a1,r1
        and #>$7fff,b
        lsl #8,b
        nop
        move b1,r4
        jset #15,x1,nextword
        move y:(r1),x0
        tfr x0,b
        tfr x0,a
        lsr #20,b
        lsl #14,a
        move b1,x1
        move x0,b
        move a1,x0
        lsl #4,b
        tfr x0,a
        move b1,x0
        asr x1,a,a
        tfr x0,b
        asr x1,b,b
        sub a,b
        move r4,y1
        move b1,x0
        mac x0,y1,a
        rts
nextword:
        move y:(r1)+,x0
        move r1,b
        sub y1,b
        cmp y0,b
        bne notedge
        move y1,r1
notedge:
        tfr x0,b
        tfr x0,a
        lsr #20,b
        lsl #4,a
        move b1,x1
        move a1,x0
        tfr x0,a
        move y:(r1),x0
        asr x1,a,a
        tfr x0,b
        lsr #20,b
        move a1,y0
        move b1,x1
        tfr x0,b
        lsl #14,b
        tfr y0,a
        move b1,x0
        tfr x0,b
        asr x1,b,b
        move r4,y1
        sub a,b
        nop
        move b1,x0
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
