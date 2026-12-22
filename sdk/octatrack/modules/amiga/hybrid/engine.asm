; Amiga pre-resampling processor for the DSP56300 interpreter.
; X:r0 interleaved high,low halves, n7 source pairs. X:r6 8 command words.
; X:r7 per-voice state. The package initializes tables at X:3780..3830.
; Helpers use raw A1/B1 after masks and sign shifts to avoid stale extensions.
; Packet words carry a stale top byte (dispatch.asm). High halves are signed:
; ASL #8, A1, ASR #8 drops it. Low halves are masked where their value counts.
entry:
    move x:(r6+2),a
    move #>$100,x0
    cmp x0,a
    blt ready
    move #>$10000,x0
    move x0,x:(r7)
    clr b
    move b,x:(r7+1)
    move b,x:(r7+2)
    move b,x:(r7+3)
    move b,x:(r7+4)
    move b,x:(r7+5)
ready:
    and #>$7f,a
    move a1,x:(r7+17)
    move n7,b
    tst b
    beq finish
    move x:(r6+3),b
    tst b
    beq postmix
    move r0,r1
    move r0,r2
    move x:(r6+5),a
    asl #8,a,a
    move a1,x:(r7+20)
    move x:(r6+4),x0
    move x0,x:(r7+21)
    move x:(r6+7),a
    asl #8,a,a
    move a1,x:(r7+22)
    move x:(r6+6),x0
    move x0,x:(r7+23)
    do b,mixend
    move x:(r7+21),a
    move x:(r7+20),a0
    move x:(r7+22),x0
    move x:(r7+23),x1
    move a1,b
    asl #8,b,b
    move b1,y1
    add x,a
    move a0,x:(r7+20)
    move a1,x:(r7+21)
    move x:(r1)+,a
    asl #8,a,a
    move a1,a
    asr #8,a,a
    move x:(r1)+,b
    asl #8,b,b
    move b1,b
    asr #8,b,b
    move b1,y0
    sub y0,a
    move a1,x0
    mpy x0,y1,a
    add y0,a
    and #>$ffff,a
    move a1,x:(r2)+
    clr b
    move b,x:(r2)+
    move x:(r1)+,a
    asl #8,a,a
    move a1,a
    asr #8,a,a
    move x:(r1)+,b
    asl #8,b,b
    move b1,b
    asr #8,b,b
    move b1,y0
    sub y0,a
    move a1,x0
    mpy x0,y1,a
    add y0,a
    and #>$ffff,a
    move a1,x:(r2)+
    clr b
    move b,x:(r2)+

mixend:
postmix:
; Match crunch_stored's mono decision before quantizing the new packet.
    clr a
    move a,x:(r7+18)
    move x:(r6+1),a
    tst a
    beq masks
    move x:(r7+6),x0
    move x:(r7+8),a
    eor x0,a
    and #>$ffff,a
    bne masks
    move x:(r7+7),x0
    move x:(r7+9),a
    eor x0,a
    and #>$ffff,a
    bne masks
    move r0,r1
    move n7,b
    do b,sameend
    move x:(r1)+,x0
    move x:(r1)+,y0
    move x:(r1)+,a
    eor x0,a
    and #>$ffff,a
    bne twosides
    move x:(r1)+,a
    eor y0,a
    and #>$ffff,a
    bne twosides
    nop
sameend:
    move #>1,x0
    move x0,x:(r7+18)
    bra masks
twosides:
    enddo
masks:
    move x:(r6),a
    move #>12,x0
    cmp x0,a
    tgt x0,a
    move a1,n3
    move #>$3800,r3
    move #>$3810,r4
    move a1,n4
    move x:(r3+n3),x0
    move x:(r4+n4),x1
    move x0,x:(r7+14)
    move x1,x:(r7+15)
    move x:(r7+17),b
    tst b
    bne stored
    move #>12,x0
    cmp x0,a
    bne fastpath
    move x:(r6+1),b
    tst b
    beq finish
fastpath:
    move x:(r7),a
    move #>$10000,x0
    cmp x0,a
    bne stored
    move r0,r1
    move r0,r2
    move x:(r6),a
    move #>12,x0
    cmp x0,a
    bge passthru
    move x:(r7+14),x1
    move x:(r7+15),y1
    move #>$7fff,y0
    move n7,b
    asl #1,b,b
    do b,roundend
    move x:(r1)+,a
    asl #8,a,a
    move a1,a
    asr #8,a,a
    move x:(r1)+,b
    and #>$ffff,b
    move #>1,x0
    beq exactlo
    add x0,a
exactlo:
    add y1,a
    cmp y0,a
    tgt y0,a
    and x1,a
    move a1,x:(r2)+
    clr b
    move b,x:(r2)+
roundend:
    bra holdlast
passthru:
    move n7,a
    asl #2,a,a
    move a1,n2
    nop
    move (r2)+n2
holdlast:
    move x:(r2-4),x0
    move x0,x:(r7+6)
    move x:(r2-3),x0
    move x0,x:(r7+7)
    move x:(r2-2),x0
    move x0,x:(r7+8)
    move x:(r2-1),x0
    move x0,x:(r7+9)
    clr a
    move a,x:(r7+1)
    move a,x:(r7+2)
    move a,x:(r7+3)
    move a,x:(r7+4)
    move a,x:(r7+5)
    bra filtered
stored:
; Full precision input with separate signed high 16 and low 12 bits.
; This implements sum(x >> 4), including the original averaging boundaries.
    move r0,r1
    move r0,r2
    move x:(r7+17),n3
    move #>$3780,r3
    nop
    move x:(r3+n3),x0
    move x0,x:(r7+16)
    move n7,b
    do b,rateend
    move x:(r7+17),a
    tst a
    beq phases
    move x:(r1+0),a
    asl #8,a,a
    move a1,a
    asr #8,a,a
    move x:(r7+2),x0
    add x0,a
    move a1,x:(r7+2)
    move x:(r1+1),a
    and #>$ffff,a
    lsr #4,a
    move x:(r7+3),x0
    add x0,a
    move a1,x:(r7+3)
    move x:(r1+2),a
    asl #8,a,a
    move a1,a
    asr #8,a,a
    move x:(r7+4),x0
    add x0,a
    move a1,x:(r7+4)
    move x:(r1+3),a
    and #>$ffff,a
    lsr #4,a
    move x:(r7+5),x0
    add x0,a
    move a1,x:(r7+5)
    move x:(r7+1),a
    add #>1,a
    move a1,x:(r7+1)
phases:
    move x:(r7),a
    move #>$10000,x0
    cmp x0,a
    blt keepheld
    sub x0,a
    move a1,x:(r7)
    move x:(r7+1),b
    move #>2,x0
    cmp x0,b
    blt takeone
    move b1,n4
    move #>$3820,r4
    lua (r7+2),r3
    move x:(r4+n4),x0
    move x0,x:(r7+19)
    bsr average
    move a1,x:(r7+6)
    move b1,x:(r7+7)
    lua (r7+4),r3
    bsr average
    move a1,x:(r7+8)
    move b1,x:(r7+9)
    bra clearacc
takeone:
    move x:(r1),a
    move x:(r1+1),b
    bsr reduce
    move a1,x:(r7+6)
    move b1,x:(r7+7)
    move x:(r1+2),a
    move x:(r1+3),b
    bsr reduce
    move a1,x:(r7+8)
    move b1,x:(r7+9)
clearacc:
    clr a
    move a,x:(r7+1)
    move a,x:(r7+2)
    move a,x:(r7+3)
    move a,x:(r7+4)
    move a,x:(r7+5)
keepheld:
    move x:(r7),a
    move x:(r7+16),x0
    add x0,a
    move a1,x:(r7)
    lua (r1+4),r1
    move x:(r7+6),x0
    move x0,x:(r2)+
    move x:(r7+7),x0
    move x0,x:(r2)+
    move x:(r7+8),x0
    move x0,x:(r2)+
    move x:(r7+9),x0
    move x0,x:(r2)+
rateend:
    nop
filtered:
    move x:(r6+1),a
    tst a
    beq finish
    move x:(r7+18),a
    tst a
    beq separate
    move x:(r7+10),x0
    move x0,x:(r7+12)
    move x:(r7+11),x0
    move x0,x:(r7+13)
separate:
    move r0,r1
    move r0,r2
    move n7,b
    do b,ledend
    move x:(r1)+,a
    move (r1)+
    asl #8,a,a
    move a1,a
    asr #9,a,a
    move a1,a
    asl #8,a,a
    move a1,x0
    move #>2009088,y1
    mpy x0,y1,a
    move x:(r7+11),x0
    mac -x0,y1,a
    move x:(r7+10),y0
    add y0,a
    move a1,x0
    move #>6008832,y1
    mpy x0,y1,a
    move a1,x0
    move x0,b
    asl #1,b,b
    sub y0,b
    move b1,x:(r7+10)
    move #>2009088,y1
    mpy x0,y1,a
    move x:(r7+11),y0
    add y0,a
    move a1,b
    asl #1,b,b
    sub y0,b
    move b1,x:(r7+11)
    add #>128,a
    asr #8,a,a
    move #>16383,x0
    cmp x0,a
    tgt x0,a
    move #>$ffc000,x0
    cmp x0,a
    tlt x0,a
    asl #1,a,a
    and #>$fffe,a
    move a1,x:(r2)+
    clr b
    move b,x:(r2)+
    move x:(r1)+,a
    move (r1)+
    asl #8,a,a
    move a1,a
    asr #9,a,a
    move a1,a
    asl #8,a,a
    move a1,x0
    move #>2009088,y1
    mpy x0,y1,a
    move x:(r7+13),x0
    mac -x0,y1,a
    move x:(r7+12),y0
    add y0,a
    move a1,x0
    move #>6008832,y1
    mpy x0,y1,a
    move a1,x0
    move x0,b
    asl #1,b,b
    sub y0,b
    move b1,x:(r7+12)
    move #>2009088,y1
    mpy x0,y1,a
    move x:(r7+13),y0
    add y0,a
    move a1,b
    asl #1,b,b
    sub y0,b
    move b1,x:(r7+13)
    add #>128,a
    asr #8,a,a
    move #>16383,x0
    cmp x0,a
    tgt x0,a
    move #>$ffc000,x0
    cmp x0,a
    tlt x0,a
    asl #1,a,a
    and #>$fffe,a
    move a1,x:(r2)+
    clr b
    move b,x:(r2)+
ledend:
    nop
finish:
    rts

; A bounded two-digit division by 2..9. Normalize the low digit first.
; For negative totals, adding divisor-1 before floor division gives C's
; truncation toward zero. The low digit also absorbs a reciprocal shortfall.
average:
    move x:(r3+1),a
    move a1,b
    and #>$fff,b
    move b1,y0
    asr #12,a,a
    move x:(r3),x0
    add x0,a
    move a1,x0
    move x0,a
    tst a
    bge positive
    move y0,a
    move x:(r7+1),y1
    add y1,a
    sub #>1,a
    move a1,y0
positive:
    move x:(r7+19),y1
    mpy x0,y1,a
    move a1,x1
    move x0,b
    move x1,x0
    move x:(r7+1),y1
    mpy x0,y1,a
    asl #23,a,a
    move a1,x0
    sub x0,b
    asl #12,b,b
    add y0,b
    move b1,x0
    move x:(r7+19),y1
    mpy x0,y1,a
    move a1,x0
    move x:(r7+1),y1
    mpy x0,y1,a
    asl #23,a,a
    move a1,y0
    sub y0,b
    cmp y1,b
    move x0,b
    blt lowdone
    add #>1,b
lowdone:
    move b1,a
    asr #12,a,a
    add x1,a
    move a1,a
    and #>$ffff,a
    asl #4,b,b
    and #>$ffff,b
    move b1,b
reduce:
    move x:(r6),x0
    move #>12,y0
    move a1,x1
    move x0,a
    cmp y0,a
    move x1,a
    bge complete
    asl #8,a,a
    move a1,a
    asr #8,a,a
    and #>$ffff,b
    beq zerolow
    add #>1,a
zerolow:
    move x:(r7+15),x0
    add x0,a
    move #>$7fff,x0
    cmp x0,a
    tgt x0,a
    move x:(r7+14),x0
    and x0,a
    clr b
complete:
    rts
