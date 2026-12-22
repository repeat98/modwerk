; Amiga source-stage adapter for the interpreter. See hybrid/README.md.
; X:$209 points at a 168-word track record. X:$418 is 0, $20, $40 or $60.
; X:$5000..$50ff state, X:$5200..$521f save area, private to this fixture.
; Site 5 permits B, R4, X0. Preserve the remaining registers we touch.
amiga_source:
    move a,x:>$20e
    move x:>$209,r4
    move x:(r4+2),b
    and #>$ff00,b
    move #>$4d00,x0
    cmp x0,b
    beq tagged
    move #>$4e00,x0
    cmp x0,b
    beq tagged
    rts
tagged:
    move a0,x:>$5200
    move a1,x:>$5201
    move a2,x:>$5202
    move x1,x:>$5203
    move y0,x:>$5204
    move y1,x:>$5205
    move r0,x:>$5206
    move r1,x:>$5207
    move r2,x:>$5208
    move r3,x:>$5209
    move r6,x:>$520a
    move r7,x:>$520b
    move n2,x:>$520c
    move n3,x:>$520d
    move n4,x:>$520e
    move n7,x:>$520f
    move m0,x:>$5210
    move m1,x:>$5211
    move m2,x:>$5212
    move m3,x:>$5213
    move m4,x:>$5214
    move m6,x:>$5216
    move m7,x:>$5217
    move #>$ffffff,m0
    move #>$ffffff,m1
    move #>$ffffff,m2
    move #>$ffffff,m3
    move #>$ffffff,m4
    move #>$ffffff,m6
    move #>$ffffff,m7
    move x:(r4+2),b
    and #>$ffff,b
    move b1,x:>$5218
    clr a
    move a,x:(r4+2)          ; restore FLEX ring high half before stock reads it
    move x:>$418,a
    asl a
    add #>$5000,a
    move a1,r7
    move #>$4e00,x0
    cmp x0,b
    bge second_packet
    move r4,a
    add #>152,a
    move a1,r6
    bsr packet_pcm
second_packet:
    move x:>$5218,b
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
    move x:>$5210,m0
    move x:>$5211,m1
    move x:>$5212,m2
    move x:>$5213,m3
    move x:>$5214,m4
    move x:>$5216,m6
    move x:>$5217,m7
    move x:>$520f,n7
    move x:>$520e,n4
    move x:>$520d,n3
    move x:>$520c,n2
    move x:>$520b,r7
    move x:>$520a,r6
    move x:>$5209,r3
    move x:>$5208,r2
    move x:>$5207,r1
    move x:>$5206,r0
    move x:>$5205,y1
    move x:>$5204,y0
    move x:>$5203,x1
    move x:>$5202,a2
    move x:>$5201,a1
    move x:>$5200,a0
    rts
packet_pcm:
    move x:(r4+1),a
    and #>$ff,a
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
