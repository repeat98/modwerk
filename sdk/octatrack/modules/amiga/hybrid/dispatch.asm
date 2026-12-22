; Amiga source-stage adapter for site 5. See hybrid/README.md.
; X:$209 points at a 168-word track record. X:$418 is 0, $20, $40 or $60.
; X:$3700..$375f state, X:$3760..$377f save area, shared scratch on each core.
; Site 5 permits B, R4, X0. Preserve the remaining registers we touch.
; A record word holds 16 bits. Its top byte is whatever the host port last
; latched ($03 after stock's boot), so mask a word before using its value.
; AND leaves A2/B2 as the read set them: reload the register from A1/B1.
amiga_source:
    move x:>$209,r4
    move x:(r4+2),b
    and #>$ff00,b
    move b1,b
    move #>$4d00,x0
    cmp x0,b
    beq tagged
    move #>$4e00,x0
    cmp x0,b
    beq tagged
    rts
tagged:
    move a0,x:>$3760
    move a1,x:>$3761
    move a2,x:>$3762
    move x1,x:>$3763
    move y0,x:>$3764
    move y1,x:>$3765
    move r0,x:>$3766
    move r1,x:>$3767
    move r2,x:>$3768
    move r3,x:>$3769
    move r6,x:>$376a
    move r7,x:>$376b
    move n2,x:>$376c
    move n3,x:>$376d
    move n4,x:>$376e
    move n7,x:>$376f
    move m0,x:>$3770
    move m1,x:>$3771
    move m2,x:>$3772
    move m3,x:>$3773
    move m4,x:>$3774
    move m6,x:>$3776
    move m7,x:>$3777
    move #>$ffffff,m0
    move #>$ffffff,m1
    move #>$ffffff,m2
    move #>$ffffff,m3
    move #>$ffffff,m4
    move #>$ffffff,m6
    move #>$ffffff,m7
    move x:(r4+2),b
    and #>$ffff,b
    move b1,b
    move b1,x:>$3778
    clr a
    move a,x:(r4+2)          ; restore FLEX ring high half before stock reads it
    move x:>$418,a
    move a1,x0
    asr #2,a,a
    neg a
    add x0,a
    add #>$3700,a
    move a1,r7
    move #>$4e00,x0
    cmp x0,b
    bge second_packet
    move r4,a
    add #>152,a
    move a1,r6
    bsr packet_pcm
second_packet:
    move x:>$3778,b
    and #>$ff,b
    beq restore
    move #>8,x0
    cmp x0,b
    blt restore
    move #>144,x0
    cmp x0,b
    bgt restore
    move x:>$209,a
    add b,a
    move a1,r4
    move x:>$209,a
    add #>160,a
    move a1,r6
    bsr packet_pcm
restore:
    move x:>$3770,m0
    move x:>$3771,m1
    move x:>$3772,m2
    move x:>$3773,m3
    move x:>$3774,m4
    move x:>$3776,m6
    move x:>$3777,m7
    move x:>$376f,n7
    move x:>$376e,n4
    move x:>$376d,n3
    move x:>$376c,n2
    move x:>$376b,r7
    move x:>$376a,r6
    move x:>$3769,r3
    move x:>$3768,r2
    move x:>$3767,r1
    move x:>$3766,r0
    move x:>$3765,y1
    move x:>$3764,y0
    move x:>$3763,x1
    move x:>$3762,a2
    move x:>$3761,a1
    move x:>$3760,a0
    rts
packet_pcm:
    ; Clean BITS, LED, reset|SRR and the mix count once for every later read.
    ; The phase and step words after them drop their own top bytes.
    move r6,r0
    do #4,cleaned
    move x:(r0),a
    and #>$ffff,a
    move a1,x:(r0)+
cleaned:
    move x:(r4+1),a
    and #>$ff,a
    move a1,a
    move a1,n7
    ; Bound the blend by the packet and the PCM by the command trailer.
    move x:(r6+3),x0
    cmp x0,a
    blt skip_pcm
    asl #2,a,a
    lua (r4+8),r0
    move r0,x0
    add x0,a
    move x:>$209,b
    add #>152,b
    move b1,x0
    cmp x0,a
    bgt skip_pcm
    bra entry
skip_pcm:
    rts
