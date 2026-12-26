; SPDX-License-Identifier: MIT
; FM DRONE en el DSP56300: un bloque de 16 muestras por paquete (bridge.c). Todo el audio: los ocho
; operadores, el feedback, las rampas, estereo, DIST (FOLD/ASYM/CRSH/HARD), continua, ganancia y el
; paso de 22,05 a 44,1 kHz. Misma aritmetica que fd_engine.c, muestra a muestra.
;
; r0: paquete de entrada (32 palabras de 16 bits) y salida (16 x L,R, muestra << 8).
; r7: estado de la pista. X:r7+$00..$3F: 4 pares de 16 palabras
;   0 cph_h 1 cph_l 2 mph_h 3 mph_l 4 fy 5 dqs 6 dqd 7 dqt 8 fbs 9 fbsd 10 fbt 11 pg 12 pgd 13 pgt
; X:r5 = r7+$40: globales
;   00 mono 01 monod 02 monot 03 nr 04 fading 05 flags 06 np 07 hold_n 08 holdl 09 holdr
;   0a vl 0b vr 0c ul 0d ur 0e dcl_h 0f dcl_l 10 dcr_h 11 dcr_l 12 ptr_par 13 p 14 width
;   15 wstep 16 g 17 gd 18 drive 19 drived 1a mix 1b mixd 1c bias 1d sb 1e m 1f mascara
;   20 largo_hold 21 modo 22 fs 23 fsd 24 alto 25..27 temporales
;   28..37 incrementos (cinc_h cinc_l minc_h minc_l por par)
; X r7+$80..$87 salida de moduladores, +$88 LB (16), +$98 RB (16); X e Y r7+$B0..$B7 fases (L).
; P:$2800 fases de arranque; P:$3000 seno 1025; P:$3800 seno 4096.

init:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r7,r5
        clr     a
        do      #$c0,iclr_z
        move    a,x:(r5)+
iclr_z:
        move    #>$2800,r4
        move    r7,r5
        do      #$4,ipha_z
        move    p:(r4)+,x0
        move    x0,x:(r5)+
        move    p:(r4)+,x0
        move    x0,x:(r5)+
        move    p:(r4)+,x0
        move    x0,x:(r5)+
        move    p:(r4)+,x0
        move    x0,x:(r5)+
        move    #>$c,n5
        move    (r5)+n5
ipha_z:
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    r7,a
        add     #>$40,a
        move    a1,r5
        move    r0,x:(r5+$27)
        move    x:(r0),x0
        jset    #$f,x0,live_z
        clr     a
        move    r0,r1
        do      #$20,mute_z
        move    a,x:(r1)+
mute_z:
        rts

; ---- el paquete -------------------------------------------------------------------------------------
live_z:
        move    x0,x:(r5+$05)
        move    x0,a
        lsr     #$2,a
        and     #>$3,a
        add     #>$1,a
        move    a1,x:(r5+$06)
        move    x:(r0+$01),x0
        move    x0,x:(r5+$24)

; incrementos: (hi << 16 | lo) << 16 = fase de 48 bits
        lua     (r0+$02),r1
        lua     (r5+$28),r2
        do      #$8,uinc_z
        move    x:(r1)+,b
        asr     #$8,b,b
        move    x:(r1)+,a
        asl     #$8,a,a
        add     b,a
        move    a1,x:(r2)+
        move    a0,x:(r2)+
uinc_z:

; destinos del indice (18 bits) y del feedback, solo de los pares pedidos
        move    r7,r1
        lua     (r0+$12),r2
        move    x:(r5+$24),a
        move    a1,x:(r5+$25)
        move    x:(r5+$06),x0
        do      x0,udq_z
        move    x:(r5+$25),a
        and     #>$3,a
        asl     #$10,a,a
        move    x:(r2)+,x0
        add     x0,a
        move    a1,x:(r1+$07)
        move    x:(r0+$16),a
        asl     #$4,a,a
        move    a1,x:(r1+$0a)
        move    x:(r5+$25),a
        lsr     #$2,a
        move    a1,x:(r5+$25)
        lua     (r1+$10),r1
udq_z:

        move    x:(r5+$05),x0
        jclr    #$5,x0,noctl_z
        bsr     control
noctl_z:

; ---- los pares ---------------------------------------------------------------------------------------
        move    r7,a
        add     #>$88,a
        move    a1,r1
        clr     a
        do      #$20,azero_z
        move    a,x:(r1)+
azero_z:
        move    r7,x:(r5+$12)
        clr     a
        move    a,x:(r5+$13)
        move    x:(r5+$03),x0
        do      x0,pairs_z
        bsr     onepair
        move    x:(r5+$12),a
        add     #>$10,a
        move    a1,x:(r5+$12)
        move    x:(r5+$13),a
        add     #>$1,a
        move    a1,x:(r5+$13)
pairs_z:

        bsr     output
        rts

; ---- cuando el ColdFire ha corrido un frame de mandos: rampas y reparto de VOIC ------------------------
control:
        move    r7,r1
        move    x:(r5+$06),x0
        do      x0,crm_z
        lua     (r1+$05),r2
        bsr     ramp
        lua     (r1+$08),r2
        bsr     ramp
        lua     (r1+$10),r1
crm_z:
        move    #>$0,a
        move    a1,x:(r5+$04)
        move    a1,x:(r5+$26)
        move    r7,r1
        move    #>$0,r3
        do      #$4,cpg_z
; destino: 0 si p >= np; 16384 si hay dos pares en su lado; si no 32767
        clr     b
        move    r3,a
        move    x:(r5+$06),x0
        cmp     x0,a
        bge     cpgt_z
        move    r3,a
        and     #>$1,a
        add     #>$3,a
        move    a1,x1
        move    x:(r5+$06),a
        move    #>$7fff,b
        move    #>$4000,y0
        cmp     x1,a
        tge     y0,b
cpgt_z:
        move    x:(r5+$05),x0
        jclr    #$4,x0,cpgn_z
        move    b1,x:(r1+$0b)
cpgn_z:
        move    b1,x:(r1+$0d)
        move    b1,y1
        move    x:(r1+$0b),x0
        move    y1,a
        sub     x0,a
        move    #>$200,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-512,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r1+$0c)
        tst     a
        beq     cpgs_z
        move    #>$1,x0
        move    x0,x:(r5+$04)
cpgs_z:
        move    x:(r1+$0b),x0
        move    y1,a
        or      x0,a
        and     #>$ffffff,a
        move    a1,x0
        move    x0,a
        tst     a
        beq     cpgk_z
        move    r3,a
        add     #>$1,a
        move    a1,x:(r5+$26)
cpgk_z:
        lua     (r1+$10),r1
        lua     (r3+$1),r3
        nop
cpg_z:
        move    x:(r5+$26),a
        move    a1,x:(r5+$03)
; el lado derecho copiado (VOIC 1)
        clr     b
        move    x:(r5+$06),a
        move    #>$1,x0
        move    #>$7fff,y0
        cmp     x0,a
        teq     y0,b
        move    b1,x:(r5+$02)
        move    x:(r5+$05),x0
        jclr    #$4,x0,cmon_z
        move    b1,x:(r5+$00)
cmon_z:
        move    x:(r5+$00),x0
        move    x:(r5+$02),a
        sub     x0,a
        move    #>$200,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-512,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r5+$01)
        tst     a
        beq     cmof_z
        move    #>$1,x0
        move    x0,x:(r5+$04)
cmof_z:
        rts

; rampa lenta: X:(r2) actual, +1 paso, +2 destino
ramp:
        move    x:(r2+$02),a
        move    x:(r2),x0
        sub     x0,a
        move    x:(r5+$05),x0
        jset    #$4,x0,rsnap_z
        tst     a
        beq     rsnap_z
        asr     #$9,a,a
        move    a1,x1
        move    x1,a
        move    #>$1,x0
        tst     a
        teq     x0,a
        move    a1,x:(r2+$01)
        rts
rsnap_z:
        move    x:(r2+$02),x0
        move    x0,x:(r2)
        move    #>$0,x0
        move    x0,x:(r2+$01)
        rts

; ---- un par: 8 muestras a 22,05 kHz -------------------------------------------------------------------
onepair:
        move    x:(r5+$12),r1
; modo: 2 feedback en rampa, 1 quieto, 0 sin
        move    #>$0,y0
        move    y0,x:(r5+$23)
        move    x:(r1+$09),a
        tst     a
        beq     pnor_z
        asl     a
        move    a1,x:(r5+$23)
        move    #>$2,y0
        bra     pmod_z
pnor_z:
        move    x:(r1+$08),a
        asr     #$4,a,a
        move    a1,x0
        move    x0,a
        tst     a
        beq     pmod_z
        move    #>$1,y0
        move    x:(r5+$04),a
        tst     a
        beq     pmod_z
        move    #>$2,y0
pmod_z:
        move    y0,x:(r5+$21)
        move    x:(r1+$08),a
        move    y0,x0
        move    x0,b
        move    #>$1,x0
        cmp     x0,b
        bne     pfsq_z
        asr     #$4,a,a
pfsq_z:
        move    a1,x:(r5+$22)
        move    y0,b
        tst     b
        bne     pkeep_z
        move    #>$0,x0
        move    x0,x:(r1+$04)
pkeep_z:

; fases del modulador
        move    x:(r5+$13),a
        asl     #$2,a,a
        add     #>$2a,a
        move    r5,x0
        add     x0,a
        move    a1,r2
        lua     (r1+$02),r3
        bsr     phases

        move    r7,a
        add     #>$80,a
        move    a1,r3
        move    r7,a
        add     #>$b0,a
        move    a1,r2
        move    x:(r5+$21),a
        tst     a
        beq     >mod_plain
        move    #>$3000,r4
        move    #>$e,x1
        move    x:(r5+$05),x0
        jclr    #$6,x0,mtab_z
        move    #>$3800,r4
        move    #>$c,x1
mtab_z:
        move    r4,x:(r5+$25)
        move    x1,x:(r5+$26)
        move    x:(r5+$22),r6
        move    x:(r5+$23),n6
        move    x:(r5+$21),a
        move    #>$2,x0
        cmp     x0,a
        beq     >mod_moving

; feedback quieto: x = mph + ((y * fs) << 5)
        move    x:(r1+$04),x0
        move    r6,y1
        move    x:(r5+$25),y0
        do      #$8,mfix_z
        mpy     x0,y1,a
        asl     #$14,a,a
        move    l:(r2)+,b
        add     b,a
        move    x:(r5+$26),x1
        lsr     x1,a
        add     y0,a
        move    a1,r4
        move    p:(r4),x1
        move    x0,a
        add     x1,a
        asr     a
        move    a1,x0
        move    x1,x:(r3)+
mfix_z:
        move    x0,x:(r1+$04)
        bra     >carrier

; feedback moviendose: x = mph + (((y >> 1) * fs) << 2), fs en rampa por muestra
mod_moving:
        move    x:(r1+$04),b
        move    x:(r5+$25),y0
        do      #$8,mmov_z
        move    b1,x0
        move    x0,a
        asr     a
        move    a1,x0
        move    r6,y1
        move    (r6)+n6
        mpy     x0,y1,a
        asl     #$11,a,a
        move    l:(r2)+,x
        add     x,a
        move    x:(r5+$26),x1
        lsr     x1,a
        add     y0,a
        move    a1,r4
        move    p:(r4),x1
        add     x1,b
        asr     b
        move    x1,x:(r3)+
mmov_z:
        move    b1,x:(r1+$04)
        bra     >carrier

mod_plain:
        do      #$8,mpla_z
        move    l:(r2)+,a
        bsr     sine
        move    a1,x:(r3)+
mpla_z:

carrier:
        move    x:(r5+$13),a
        asl     #$2,a,a
        add     #>$28,a
        move    r5,x0
        add     x0,a
        move    a1,r2
        move    x:(r5+$12),r3
        bsr     phases
        move    x:(r5+$12),r1
        move    x:(r1+$05),r4
        move    x:(r1+$06),a
        asl     a
        move    a1,n4
        move    r7,a
        add     #>$80,a
        move    a1,r3
        move    r7,a
        add     #>$b0,a
        move    a1,r2
; LB para los pares 0 y 2, RB para 1 y 3
        move    x:(r5+$13),a
        and     #>$1,a
        asl     #$4,a,a
        add     #>$88,a
        move    r7,x0
        add     x0,a
        move    a1,r6
        move    x:(r5+$04),a
        tst     a
        bne     >car_gain

        do      #$8,cpla_z
        move    (r4)+n4
        move    r4,a
        asr     #$3,a,a
        move    a1,y1
        move    x:(r3)+,x0
        mpy     x0,y1,a
        asl     #$13,a,a
        move    l:(r2)+,x
        add     x,a
        bsr     sine
        move    x:(r6),x0
        add     x0,a
        move    a1,x:(r6)+
cpla_z:
        bra     >pdone

car_gain:
        move    x:(r1+$0b),a
        asl     #$8,a,a
        move    a1,r5
        move    x:(r1+$0c),a
        asr     #$3,a,a
        move    a1,x0
        move    x0,a
        asl     #$8,a,a
        move    a1,n5
        do      #$8,cgai_z
        move    (r4)+n4
        move    r4,a
        asr     #$3,a,a
        move    a1,y1
        move    x:(r3)+,x0
        mpy     x0,y1,a
        asl     #$13,a,a
        move    l:(r2)+,x
        add     x,a
        bsr     sine
        move    a1,x0
        move    (r5)+n5
        move    r5,y1
        mpy     x0,y1,a
        move    x:(r6),x0
        add     x0,a
        move    a1,x:(r6)+
cgai_z:
        move    r7,a
        add     #>$40,a
        move    a1,r5

pdone:
; el indice sin pasarse del destino
        move    r4,a
        move    x:(r1+$07),x0
        move    x:(r1+$06),b
        tst     b
        beq     pdqs_z
        bmi     pdqn_z
        cmp     x0,a
        tgt     x0,a
        bra     pdqs_z
pdqn_z:
        cmp     x0,a
        tlt     x0,a
pdqs_z:
        move    a1,x:(r1+$05)
; el feedback: fbs + fbsd * 16
        move    x:(r1+$09),a
        asl     #$4,a,a
        move    x:(r1+$08),x0
        add     x0,a
        move    x:(r1+$0a),x0
        move    x:(r1+$09),b
        tst     b
        beq     pfbs_z
        bmi     pfbn_z
        cmp     x0,a
        tgt     x0,a
        bra     pfbs_z
pfbn_z:
        cmp     x0,a
        tlt     x0,a
pfbs_z:
        move    a1,x:(r1+$08)
; el volumen del par, si VOIC esta cambiando
        move    x:(r5+$04),a
        tst     a
        beq     ppgx_z
        move    x:(r1+$0c),x0
        move    x:(r1+$0b),a
        add     x0,a
        move    x:(r1+$0d),x0
        move    x:(r1+$0c),b
        tst     b
        beq     ppgs_z
        bmi     ppgn_z
        cmp     x0,a
        tgt     x0,a
        bra     ppgs_z
ppgn_z:
        cmp     x0,a
        tlt     x0,a
ppgs_z:
        move    a1,x:(r1+$0b)
ppgx_z:
        rts

; r2: incremento (h,l), r3: fase (h,l). Escribe 8 fases en L:(r7+$b0) y guarda la ultima.
phases:
        move    x:(r2)+,x1
        move    x:(r2),x0
        move    x:(r3)+,a
        move    x:(r3)-,y0
        move    y0,a0
        move    r7,b
        add     #>$b0,b
        move    b1,r2
        do      #$8,phl_z
        add     x,a
        move    a10,l:(r2)+
phl_z:
        move    a1,x:(r3)+
        move    a0,x:(r3)
        rts

; ---- salida: estereo, DIST, continua, ganancia y a 44,1 kHz --------------------------------------------
output:
        move    x:(r0+$17),a
        asl     #$8,a,a
        move    a1,x:(r5+$14)
        move    x:(r0+$18),a
        sub     #>$8000,a
        asl     #$8,a,a
        move    a1,x:(r5+$15)
        move    x:(r0+$19),a
        asl     #$8,a,a
        move    a1,x:(r5+$16)
        move    x:(r0+$1a),a
        sub     #>$8000,a
        asl     #$8,a,a
        move    a1,x:(r5+$17)
        move    x:(r5+$24),a
        lsr     #$9,a
        and     #>$1f,a
        asl     #$10,a,a
        move    x:(r0+$1b),x0
        add     x0,a
        move    a1,x:(r5+$18)
        move    x:(r0+$1c),a
        sub     #>$8000,a
        move    a1,x:(r5+$19)
        move    x:(r5+$24),a
        lsr     #$8,a
        and     #>$1,a
        asl     #$10,a,a
        move    x:(r0+$1d),x0
        add     x0,a
        sub     #>$8000,a
        move    a1,x:(r5+$1a)
        move    x:(r0+$1e),a
        sub     #>$8000,a
        move    a1,x:(r5+$1b)
        move    x:(r0+$1f),x0
        move    x0,x:(r5+$1c)

        move    #>$8,x0
        move    x0,x:(r5+$1e)
        move    x:(r5+$05),a
        and     #>$3,a
        move    #>$2,x0
        cmp     x0,a
        beq     >crsh_up

; ul/ur: la ultima a media velocidad
        move    r7,a
        add     #>$8f,a
        move    a1,r1
        move    x:(r1),x0
        move    x0,x:(r5+$0c)
        move    #>$0,y0
        move    x:(r5+$03),a
        move    #>$2,x0
        cmp     x0,a
        blt     ulur_z
        move    x:(r1+$10),y0
ulur_z:
        move    y0,x:(r5+$0d)
        bsr     premix
        bsr     widen
        move    x:(r5+$05),a
        and     #>$3,a
        move    #>$3,x0
        cmp     x0,a
        beq     >dh_z
        move    x:(r5+$05),x0
        jset    #$7,x0,fin_z
        jset    #$0,x0,da_z
        move    r7,a
        add     #>$88,a
        move    a1,r1
        bsr     fold
        move    r7,a
        add     #>$98,a
        move    a1,r1
        bsr     fold
        bra     >fin_z
da_z:
        move    x:(r5+$1c),a
        bsr     smooth
        move    a1,x:(r5+$1d)
        move    r7,a
        add     #>$88,a
        move    a1,r1
        bsr     asym
        move    r7,a
        add     #>$98,a
        move    a1,r1
        bsr     asym
        bra     >fin_z
dh_z:
        move    r7,a
        add     #>$88,a
        move    a1,r1
        bsr     hard
        move    r7,a
        add     #>$98,a
        move    a1,r1
        bsr     hard

fin_z:
        move    r7,a
        add     #>$88,a
        move    a1,r1
        move    r0,r2
        lua     (r5+$0a),r3
        lua     (r5+$0e),r6
        bsr     half
        move    r7,a
        add     #>$98,a
        move    a1,r1
        move    r0,r2
        move    (r2)+
        lua     (r5+$0b),r3
        lua     (r5+$10),r6
        bsr     half
        rts

fold:
        move    x:(r5+$18),r4
        move    x:(r5+$19),n4
        move    x:(r5+$1a),r6
        move    x:(r5+$1b),n6
        do      #$8,fld_z
        bsr     drv
        asr     #$c,a,a
        asl     #$1f,a,a
        bsr     sine
        bsr     blend
        nop
fld_z:
        rts

asym:
        move    x:(r5+$18),r4
        move    x:(r5+$19),n4
        move    x:(r5+$1a),r6
        move    x:(r5+$1b),n6
        do      #$8,asm_z
        bsr     drv
        asr     #$c,a,a
        asl     #$18,a,a
        move    x:(r5+$1c),x0
        add     x0,a
        bsr     smooth
        move    x:(r5+$1d),x0
        sub     x0,a
        bsr     blend
        nop
asm_z:
        rts

hard:
        move    x:(r5+$18),r4
        move    x:(r5+$19),n4
        do      #$8,hrd_z
        bsr     drv
        asr     #$c,a,a
        asl     #$18,a,a
        bsr     clip
        move    a1,x:(r1)+
hrd_z:
        rts

; final a media velocidad. r1: buffer, r2: salida (paso 2), r3: vl/vr, r6: continua (h,l)
half:
        move    x:(r6)+,b
        move    x:(r6)-,x0
        move    x0,b0
        move    x:(r5+$16),r4
        move    x:(r5+$17),n4
        move    x:(r3),y0
        move    #>$2,n2
        do      #$8,hlf_z
        move    x:(r1),a
        asr     #$10,a,a
        sub     b,a
        asr     #$7,a,a
        add     a,b
        clr     a
        add     b,a
        asl     #$10,a,a
        move    a1,x0
        move    x:(r1)+,a
        sub     x0,a
        move    a1,x0
        move    (r4)+n4
        move    r4,y1
        mpy     x0,y1,a
        bsr     clip
        move    a1,x0
        move    y0,a
        add     x0,a
        asr     a
        move    a1,x1
        move    x1,a
        asl     #$8,a,a
        move    a1,x:(r2)+n2
        move    x0,y0
        move    x0,a
        asl     #$8,a,a
        move    a1,x:(r2)+n2
hlf_z:
        move    b1,x:(r6)+
        move    b0,x:(r6)
        move    y0,x:(r3)
        rts

; ---- CRSH: se sube antes a 44,1 kHz (16 muestras) -----------------------------------------------------
crsh_up:
        move    #>$10,x0
        move    x0,x:(r5+$1e)
        move    r7,a
        add     #>$88,a
        move    a1,r1
        lua     (r5+$0c),r3
        bsr     upsample
        move    x:(r5+$03),a
        move    #>$2,x0
        cmp     x0,a
        bge     cru_z
        move    #>$0,x0
        move    x0,x:(r5+$0d)
        move    r7,a
        add     #>$98,a
        move    a1,r1
        clr     a
        do      #$10,crz_z
        move    a,x:(r1)+
crz_z:
        bra     cru2_z
cru_z:
        move    r7,a
        add     #>$98,a
        move    a1,r1
        lua     (r5+$0d),r3
        bsr     upsample
cru2_z:
        bsr     premix
        bsr     widen
; mascara de bits y largo del hold
        move    x:(r5+$1c),a
        and     #>$f,a
        move    a1,x0
        move    #>$ffffff,b
        asl     x0,b,b
        move    b1,x:(r5+$1f)
        move    x:(r5+$1c),a
        lsr     #$8,a
        move    a1,x:(r5+$20)
        move    r7,a
        add     #>$88,a
        move    a1,r1
        move    r0,r2
        lua     (r5+$08),r3
        lua     (r5+$0e),r6
        bsr     full
        move    r7,a
        add     #>$98,a
        move    a1,r1
        move    r0,r2
        move    (r2)+
        lua     (r5+$09),r3
        lua     (r5+$10),r6
        bsr     full
        move    x:(r5+$25),x0
        move    x0,x:(r5+$07)
; vl/vr: la ultima salida
        move    x:(r0+$1e),a
        asr     #$8,a,a
        move    a1,x:(r5+$0a)
        move    x:(r0+$1f),a
        asr     #$8,a,a
        move    a1,x:(r5+$0b)
        rts

; de 8 a 16 en su sitio, de atras adelante. r1: buffer, r3: ultima
upsample:
        move    r1,a
        add     #>$7,a
        move    a1,r2
        add     #>$8,a
        move    a1,r4
        move    x:(r2)-,x1
        move    x:(r3),y0
        move    x1,x:(r3)
        do      #$7,ups_z
        move    x1,x:(r4)-
        move    x:(r2)-,x0
        move    x0,a
        add     x1,a
        asr     a
        move    a1,x:(r4)-
        move    x0,x1
ups_z:
        move    x1,x:(r4)-
        move    x1,a
        add     y0,a
        asr     a
        move    a1,x:(r4)
        rts

; final a velocidad entera con CRSH. r3: hold, r6: continua
full:
        move    x:(r6)+,b
        move    x:(r6)-,x0
        move    x0,b0
        move    x:(r5+$16),r4
        move    x:(r5+$17),n4
        move    x:(r3),y0
        move    #>$2,n2
        move    x:(r5+$07),x1
        do      #$10,ful_z
        move    x1,a
        tst     a
        bne     fhld_z
        move    x:(r1),a
        move    x:(r5+$1f),x0
        and     x0,a
        move    a1,y0
        move    x:(r5+$20),x1
fhld_z:
        move    x1,a
        sub     #>$1,a
        move    a1,x1
        move    (r1)+
        move    y0,a
        asr     #$10,a,a
        sub     b,a
        asr     #$8,a,a
        add     a,b
        clr     a
        add     b,a
        asl     #$10,a,a
        move    a1,x0
        move    y0,a
        sub     x0,a
        move    a1,x0
        move    (r4)+n4
        move    r4,y1
        mpy     x0,y1,a
        move    #>$7fff,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-32767,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x0
        move    x0,a
        asl     #$8,a,a
        move    a1,x:(r2)+n2
ful_z:
        move    b1,x:(r6)+
        move    b0,x:(r6)
        move    y0,x:(r3)
        move    x1,x:(r5+$25)
        rts

; reparto antes de la anchura: VOIC cambiando, o dos pares en un lado, o el derecho copia
premix:
        move    r7,a
        add     #>$88,a
        move    a1,r1
        add     #>$10,a
        move    a1,r2
        move    x:(r5+$04),a
        tst     a
        beq     >pfix_z
; r = rb + ((l * mono) >> 15), mono en rampa (monod >> 3 o >> 4 por muestra)
        move    x:(r5+$01),a
        asr     #$3,a,a
        move    x:(r5+$1e),b
        move    #>$10,x0
        cmp     x0,b
        bne     pmst_z
        asr     a
pmst_z:
        move    a1,x0
        move    x0,a
        asl     #$8,a,a
        move    a1,n4
        move    x:(r5+$00),a
        asl     #$8,a,a
        move    a1,r4
        move    x:(r5+$1e),x0
        do      x0,pmra_z
        move    (r4)+n4
        move    r4,y1
        move    x:(r1)+,x0
        mpy     x0,y1,a
        move    a1,x1
        move    x:(r2),a
        add     x1,a
        move    a1,x:(r2)+
pmra_z:
; el estado avanza el paso entero, sin pasarse
        move    x:(r5+$01),x0
        move    x:(r5+$00),a
        add     x0,a
        move    x:(r5+$02),x0
        move    x:(r5+$01),b
        tst     b
        beq     pmoe_z
        bmi     pmon_z
        cmp     x0,a
        tgt     x0,a
        bra     pmoe_z
pmon_z:
        cmp     x0,a
        tlt     x0,a
pmoe_z:
        move    a1,x:(r5+$00)
        rts
pfix_z:
        move    x:(r5+$06),a
        move    #>$2,x0
        cmp     x0,a
        bge     psid_z
        move    x:(r5+$1e),x0
        do      x0,pcop_z
        move    x:(r1)+,x1
        move    x1,x:(r2)+
pcop_z:
        rts
psid_z:
        move    #>$3,x0
        cmp     x0,a
        blt     pret_z
        move    x:(r5+$1e),x0
        do      x0,phal_z
        move    x:(r1),a
        asr     a
        move    a1,x:(r1)+
phal_z:
        move    x:(r5+$06),a
        move    #>$4,x0
        cmp     x0,a
        blt     pret_z
        move    x:(r5+$1e),x0
        do      x0,phrf_z
        move    x:(r2),a
        asr     a
        move    a1,x:(r2)+
phrf_z:
pret_z:
        rts

; anchura: medios y lados
widen:
        move    r7,a
        add     #>$88,a
        move    a1,r1
        add     #>$10,a
        move    a1,r2
        move    x:(r5+$14),r4
        move    x:(r5+$15),n4
        move    x:(r5+$1e),x0
        do      x0,wid_z
        move    (r4)+n4
        move    x:(r2),x0
        move    x:(r1),a
        add     x0,a
        asr     a
        move    a1,x1
        move    x:(r1),b
        sub     x0,b
        asr     b
        move    b1,x0
        move    r4,y1
        mpy     x0,y1,b
        move    b1,y0
        move    x1,a
        add     y0,a
        move    a1,x:(r1)+
        move    x1,a
        sub     y0,a
        move    a1,x:(r2)+
wid_z:
        rts

; (l * dr) con dr = drive >> 5, deja A = 2 * producto
drv:
        move    (r4)+n4
        move    r4,a
        asr     #$5,a,a
        move    a1,y1
        move    x:(r1),x0
        mpy     x0,y1,a
        rts

; mezcla: a1 = distorsionado, X:(r1) = seco, r6 = mezcla (Q16)
blend:
        move    a1,y0
        move    (r6)+n6
        move    r6,b
        asr     #$4,b,b
        move    #>$1000,x0
        cmp     x0,b
        bge     bwet_z
        move    b1,x0
        move    x0,b
        asl     #$b,b,b
        move    b1,y1
        move    x:(r1),x1
        move    y0,a
        sub     x1,a
        move    a1,x0
        mpy     x0,y1,a
        move    a1,y0
        move    x1,a
        add     y0,a
        move    a1,x:(r1)+
        rts
bwet_z:
        move    y0,x:(r1)+
        rts

; 1,5 x - 0,5 x^3 sobre a1
smooth:
        bsr     clip
        move    a1,x0
        move    x0,a
        asl     #$8,a,a
        move    a1,y1
        mpy     x0,y1,a
        move    x0,x1
        move    a1,x0
        mpy     x0,y1,a
        move    a1,y0
        move    x1,a
        asl     a
        add     x1,a
        sub     y0,a
        asr     a
        move    a1,x0
        move    x0,a
        rts

clip:
        move    #>$7fff,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-32767,x0
        cmp     x0,a
        tlt     x0,a
        rts

; seno interpolado: A = fase << 16. Sale en a1. Usa b, x0, y0, y1, r4 no (r1 se guarda fuera).
sine:
        clr     b
        add     a,b
        asl     #$9,b,b
        and     #>$7fff00,b
        lsr     #$e,a
        add     #>$3000,a
        move    a1,r0
        move    b1,y1
        move    p:(r0)+,y0
        move    p:(r0),a
        sub     y0,a
        move    a1,x0
        move    y0,a
        mac     x0,y1,a
        move    x:(r7+$67),r0
        rts
