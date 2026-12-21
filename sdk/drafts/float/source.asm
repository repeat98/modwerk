; Site 5 chain ABI. Non-FLOAT records must continue through the chain.
fs01:
        move    a,x:>$20e
        move    x:>$209,r4
        move    #>$464c,x0
        move    x:(r4),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        bne     fs02
        move    x:(r4+$2),b
        and     #>$ffff,b
        move    b1,b
        move    #>$4f54,x0
        cmp     x0,b
        beq     fs03
fs02:
        rts
fs03:
        move    x:>$20b,a
        add     #>$80,a
        move    a,x:>$20b
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        bsr     fs04
        move    ssh,x0
        jmp     @EXIT@
fs04:
