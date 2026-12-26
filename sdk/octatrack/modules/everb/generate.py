#!/usr/bin/env python3
"""Generate everb.asm, the E-Verb DSP56300 source, from its design constants.

    python3 generate.py            # print the source
    python3 generate.py --write    # rewrite everb.asm beside this file
    python3 generate.py --check    # exit 1 unless everb.asm is exactly what this prints

everb.asm is committed and is what the builder assembles; this script is how
it was written. The module's gate (verify.py) runs --check, so the two cannot
drift. Original code (MIT, see LICENSE); the design follows Tom Erbe's ICMC
2015 paper (CC BY 3.0), credited in README.md.
"""
import math
import pathlib
import re
import sys

# ---- design constants, layout and emit helpers ----------------------------------
FT = 22050.0                      # tank rate
L = [3163, 2659, 2237, 1889]      # line maxima at SIZE 127 (primes), tank samples
A = [281, 239, 199, 163]          # in-loop allpass maxima at SIZE 127 (primes)
PRE = 5512                        # the PRE law's scale (0.1.1's)
PRE_MAX = 5013                    # the pre-delay segment: with the lines and allpasses below, the ring is exactly RING
D_MAX = PRE_MAX - 5               # D clamps here (227 ms), a few samples inside the segment
RING = 0x3dfe                     # ring words: the slot below Sidechain Compressor's key window (+$3DFE..)
CLR_CALLS = -(-RING // 128)       # 128-word clearing calls
CLR_WAIT = 128                    # 0.1.1's start-up: 128 dry calls, the first four clear nothing
HB = [0.160421, 0.496365, 0.830509]   # interpolator: elliptic halfband n=3 (39 dB from 13 kHz): path 0 = c0, c2; path 1 = c1
HD = [0.287369, 0.765357]             # decimator: n=2 (31 dB from 14 kHz): path 0 = c0, path 1 = c1
EXP = [0.99988026, 0.69016736, 0.2276436, 0.03729821]  # 2^v, v in [-1.125, 0]
SINP = [1.5703367802258712, -0.6421070455330973, 0.07177026530722608]
CLP_MIN = 0.07
INJ = 0.5                         # tank input gain
ER_G = 0.5                        # early-reflection tap gain
RDC = 1 - 2 * math.pi * 6 / FT       # in-loop DC blockers, lines 0 and 1
RDCIN = 1 - 2 * math.pi * 10 / FT    # input DC blocker
KTLO = 1 - math.exp(-2 * math.pi * 250 / FT)     # tilt: low shelf corner
_K = math.tan(math.pi * 2000 / FT)                # tilt: high shelf corner, bilinear high-pass
THG = 1 / (1 + _K)
THC = (1 - _K) / (1 + _K)
KENV = 1.0 / 1024
PRE_OCT = math.log2(PRE / 154.0)
W_MIN = 926
U_WMIN = math.log2(W_MIN / 154.0) / PRE_OCT
U_DMAX = math.log2(D_MAX / 154.0) / PRE_OCT
ONE = 0.99999988


def q23(xv):
    v = int(round(xv * 8388608.0))
    v = max(-0x800000, min(0x7fffff, v))
    return v & 0xffffff


def hx(v):
    return '$%06x' % (v & 0xffffff)


def fq(xv):
    return hx(q23(xv))


seg = {}
off = 0
for name, maxd in [('pre', PRE_MAX)] + [('ap%d' % i, a) for i, a in enumerate(A)] + [('ln%d' % i, l) for i, l in enumerate(L)]:
    seg[name] = off
    off -= maxd + 3
RING_USED = -off
assert RING_USED <= RING

# ---- the scheduled blocks ---------------------------------------------------------
# Straight code between two branches, in execution order. @name is a state word read
# through r3 (its reading order here IS the layout of that stream); @name^r1 is read
# through r1 or written through r2 in the order of RW below, @name^r4 through r4.
# A trailing - counts the pointer down, . leaves it, n adds its n register.
BLOCKS = {
    'FOLD': '''
move #$3d,n1
move r7,r1
move #$2,n2
move x:(r7+&frac),x1
move (r1)+n1
move #$2,n1
move r1,r2
move @v_dg^r1,a
move @d_dg^r1,y1
mac y1,x1,a | @v_S^r1,b
move @d_S^r1n,y1
mac y1,x1,b | a,@v_dg^r2n
move x:(r7+&t_S),a
move b,y1
move x:(r7+&u_S),b
sub b,a
asr #$3,a,a
add a,b | @v_c2^r1,a
move y1,@v_S^r2
move b,x:(r7+&u_S)
sub y1,b | @d_c2^r1,y1
asr #$3,b,b
move #$16,n1
mac y1,x1,a | b,@d_S^r2n
move @v_e^r1,b
move a,@v_c2^r2n
move #$17,n2
move @d_e^r1n,x0
mac x1,x0,b | #$5,n1
move @v_clp^r1,a
move b,@v_e^r2n
move #$2,n2
move @d_clp^r1,x0
mac x1,x0,a | @v_G^r1,b
move @d_G^r1n,y1
move a,@v_clp^r2n
move #$6,n2
mac y1,x1,b | @v_dk^r1,a
move @d_dk^r1,x0
move #$4,n1
move b,@v_G^r2n
move #$2,n2
move @v_prel^r1,b
mac x1,x0,a | @d_prel^r1n,x0
move #$11,n1
move a,@v_dk^r2n
move #$5,n2
mac x1,x0,b | @v_gap^r1,a
move @d_gap^r1n,y0
move #$2,n1
move b,@v_prel^r2n
move #$12,n2
move @v_t1^r1,b
mac x1,y0,a
move @d_t1^r1n,y1
move a,@v_gap^r2n
move #$3,n2
mac y1,x1,b | @v_t2^r1,a
nop
move @d_t2^r1,x0
move b,@v_t1^r2n
move #$2,n2
move @v_t0^r1,b
mac x1,x0,a | @d_t0^r1,x0
mac x1,x0,b
move a,@v_t2^r2n
move b,@v_t0^r2.
''',
    'KG0': '''
move x:(r6+$e),a
move x:(r7+&env),b
and #>$ff0000,a
asl #$2,b,b
move a1,y0
tfr y0,b | b,x0
sub #>$400000,b
move x:(r6+$d),a
move b,y1
mpyi #>$KTILT,y1,b
asl #$2,b,b
asl #$8,a,a
and #>$ff0000,a
move b,x1
mpy x1,x0,a | a1,y1
move x:(r6+$0),x1
tfr y1,a | a,y1
sub #>$400000,a
mpyi #>$KNOB,x1,b
asl b | a,x1
mpyi #>$KTILT,x1,a
asl #$2,a,a
add y1,b | #$0,y0
tst b | a,x1
tlt y0,b
move x:(r6+$1),y0
mpy x1,x0,a | b,y1
mpyi #>$SZK,y1,b
sub #>$SZK,b
move a,x1
move b,x0
mpyi #>$EXP3,x0,b
add #>$EXP2,b
mpyi #>$KNOB,y0,a
asl a | b,y0
mpy y0,x0,b | #>$SZK,y0
add #>$EXP1,b
move y1,x:(r7+&us)
tfr a,b | b,y1
cmp y0,b
tlt y0,b
add x1,a | #$0,y0
mpy x0,y1,b | b,x1
add #>$EXP0,b
cmp x1,a
tge x1,a
tst a | b,x0
tlt y0,a
mpy x0,x0,b
move a,x0
mpyi #>$DCW,x0,a
asl a
neg a | b,y0
mpyi #>$DCS,x0,b
add #>$ONE,a
mpy y0,y0,b | b,y0
move a,x0
mpy x0,x0,b | b,x0
neg b
add #>$ONE,b
move x:(r7+&v_G),x1
move b,y1
mpyi #>$DCT,y1,b
tst a
tle y0,b
sub x1,b
asr #$3,b,b
mpy x0,x0,a
move b,x:(r7+&d_G)
move a,x:(r7+&t_S)
''',
    'KG1A': '''
move x:(r6+$2),y0
mpyi #>$KNOB,y0,a
asl a | #>$GAPX,x0
move x:(r7+&v_gap),y0
move a,x1
mpyi #>$GAPK,x1,a
asl #$2,a,a
cmp x0,a | x1,b
tge x0,a
sub #>$DM0,b
tst b | #$0,y1
tlt y1,b
move x:(r7+&v_clp),x1
sub y0,a | b,y0
asr #$3,a,a
move x:(r6+$3),b
sub #>$400000,b
move a,x:(r7+&d_gap)
mpyi #>$DMK,y0,a
asl a | b,y0
mpyi #>$KTILT,y0,b
asl #$2,b,b
neg a
move b,x0
mpyi #>$CYC,x0,b
add #>$ONE,a
tfr x0,b | b,y0
mpy y0,x0,a | a,y0
tst b
tge y1,a
mpy y0,y0,b
move x:(r7+&v_c2),y1
sub y1,a | b,y0
mpyi #>$CLP1,y0,b
add #>$CLP0,b
sub x1,b
asr #$3,b,b
move a,y0
move b,x:(r7+&d_clp)
tfr y0,b
asr #$3,b,b
abs a
tfr y1,b | b,x1
add y0,b
cmp #>$000400,a
move #$0,a
tge y1,b
tge x1,a
move b,y0
move a,x:(r7+&d_c2)
move y0,x:(r7+&v_c2)
''',
    'KG1B': '''
move x:(r6+$4),y0
mpyi #>$KNOB,y0,a
asl a
move x:(r7+&v_e),x0
sub x0,b | a,y1
mpyi #>$SPDK,y1,a
asl a
sub #>$SPDO,a
abs b | b,y1
tfr y1,a | a,x1
asr #$3,a,a
nop
tfr x0,a | a,y0
add y1,a
cmp #>$000400,b
tge x0,a
move #$0,b
tge y0,b
move a,x:(r7+&v_e)
mpyi #>$EXP3,x1,a
add #>$EXP2,a
move b,x:(r7+&d_e)
move x:(r7+&us),x0
mpyi #>$SHK,x0,b
move a,y0
mpy x1,y0,a | b,y0
add #>$EXP1,a
mpyi #>$EXP3,y0,b
add #>$EXP2,b
move a,y1
mpy y1,x1,b | b,x0
mpy y0,x0,a
add #>$EXP1,a
add #>$EXP0,b
move a,x0
mpy y0,x0,a | b,x0
add #>$EXP0,a
mpy x0,x0,b
move a,y0
mpy y0,y0,a | b,x0
mpy x0,x0,b
move a,y0
mpy y0,y0,a | b,y0
mpy y0,y0,b
move a,x0
mpy x0,x0,a | b,x0
mpyi #>$DPK,x0,b
and #>$fffffe,b
move a,y1
move b1,x1
mpyi #>$DPS,y1,b
move x:(r7+&sigt),a
and #>$fffffe,b
tst a
teq x1,b
mpyi #>$KOSC,x0,a
move b1,x:(r7+&dp)
move a,x:(r7+&kosc)
''',
    'KG2': '''
move x:(r6+$c),a
and #>$00ff00,a
asl #$8,a,a
move x:(r7+&v_prel),y1
move a1,y0
mpyi #>$KNOB,y0,a
asl a
nop
move a,y0
mpyi #>$PRK,y0,b
sub #>$PRK,b
tfr y0,a | #>$ULO,y0
cmp y0,a | #>$UHI,x0
tlt y0,a
cmp x0,a | b,x1
tgt x0,a
mpyi #>$EXP3,x1,b
add #>$EXP2,b
move a,x0
mpyi #>$PRN,x0,a
move b,x0
mpy x1,x0,b | a,x0
mpyi #>$EXP3,x0,a
add #>$EXP2,a
add #>$EXP1,b
move a,y0
mpy y0,x0,b | b,y0
add #>$EXP1,b
mpy x1,y0,a
add #>$EXP0,a
move b,y0
mpy y0,x0,a | a,y0
add #>$EXP0,a
mpy y0,y0,b
move a,x0
mpy x0,x0,a | b,x0
mpy x0,x0,b
move a,x0
mpy x0,x0,a | b,y0
mpy y0,y0,b | #>$DMX,x0
cmp x0,b | a,y0
tgt x0,b
mpy y0,y0,a
sub y1,b
move a,y1
asr #$3,b,b
mpyi #>$DRH,y1,a
move b,x:(r7+&d_prel)
move a1,x:(r7+&drho)
''',
    'KG3': '''
mpy x0,x0,a
move #>$ONE,b
sub x0,b | a,x1
mpyi #>$SIN2,x1,a
add #>$SIN1,a
move b,y0
mpy y0,y0,a | a,y1
mpy y1,x1,b
move a,x1
mpyi #>$SIN2,x1,a
add #>$SIN1,a
add #>$SIN0,b
move a,y1
mpy y1,x1,b | b,x1
add #>$SIN0,b
mpy x1,x0,a
asl a | b,x0
mpy y0,x0,b | @v_dg^r1.,y0
asl b | a,n2
sub #>$ONE,b
sub y0,b | #$43,n1
move x:(r6+$c),a
and #>$ff0000,a
abs b | b,x1
tfr x1,a | a1,y1
asr #$3,a,a
nop
tfr y1,a | a,y1
sub #>$400000,a
nop
move a,x0
mpyi #>$KTILT,x0,a
asl #$2,a,a
nop
tfr y0,a | a,x0
add x1,a
cmp #>$000400,b
move #$0,b
tge y0,a
tge y1,b
tfr x0,a | a,@v_dg^r1
sub #>$ONE,a
asr a
move b,@d_dg^r1n
move a,x1
mpyi #>$EXP3,x1,a
add #>$EXP2,a
tfr x0,b
add #>$ONE,b
asr b | a,y1
mpy y1,x1,a
add #>$EXP1,a
neg b
move a,y0
mpy x1,y0,b | b,y1
mpyi #>$EXP3,y1,a
add #>$EXP2,a
add #>$EXP0,b
move a,y0
mpy y1,y0,b | b,x0
add #>$EXP1,b
mpy x0,x0,a
move b,x1
mpy y1,x1,b | a,y0
add #>$EXP0,b
mpy y0,y0,a | n2,x1
move b,x0
mpy x0,x0,b | a,y0
mpyi #>$TSCALE,x1,a
move b,x0
mpy x0,x0,b | @v_t0^r1.,x0
sub x0,a | a,n5
mpy y0,y0,b | b,n4
move a,y0
tfr y0,b | b,n3
asr #$3,b,b
abs a | #>$fffffa,n1
tfr x0,b | b,x1
add y0,b | n5,y1
cmp #>$000400,a
tge x0,b
move n4,a
move b,@v_t0^r1
move #$0,b
tge x1,b
sub #>$200000,a
move b,@d_t0^r1n
move a,y0
mpy y1,y0,a | @v_t1^r1.,x0
asl #$2,a,a
sub x0,a | #$2,n1
move n3,b
sub #>$080000,b
abs a | a,y1
tfr y1,b | b,y0
asr #$3,b,b
nop
tfr x0,b | b,x1
add y1,b | n5,y1
cmp #>$000400,a
move #$0,a
tge x0,b
tge x1,a
move b,@v_t1^r1
mpy y1,y0,b | a,@d_t1^r1n
move @v_t2^r1.,x1
asl #$4,b,b
sub x1,b
nop
move b,y1
abs b | y1,a
asr #$3,a,a
nop
tfr x1,a | a,x0
add y1,a
cmp #>$000400,b
move #$0,b
tge x1,a
tge x0,b
move a,@v_t2^r1
move b,@d_t2^r1.
''',
    'KM': '''
clr a | @v_dg^r1.,y0
sub y0,a
nop
move a,x0
tfr x0,b
asr #$3,b,b
abs a | #$43,n1
tfr y0,b | b,y1
add x0,b
cmp #>$000400,a
move #$0,a
tge y0,b
tge y1,a
clr b | b,@v_dg^r1
move a,@d_dg^r1n
move @v_t0^r1.,y0
sub y0,b
nop
move b,y1
tfr y1,a
asr #$3,a,a
abs b
tfr y0,a | a,x0
add y1,a | #>$fffffa,n1
cmp #>$000400,b
tge y0,a
move #$0,b
tge x0,b
move a,@v_t0^r1
move b,@d_t0^r1n
clr a | @v_t1^r1.,x1
sub x1,a
nop
move a,x0
tfr x0,b
asr #$3,b,b
abs a
tfr x1,b | b,y1
add x0,b | #$2,n1
cmp #>$000400,a
tge x1,b
move #$0,a
tge y1,a
move b,@v_t1^r1
move a,@d_t1^r1n
clr a | @v_t2^r1.,y1
sub y1,a
nop
move a,y0
abs a | y0,b
asr #$3,b,b
nop
tfr y1,b | b,x0
add y0,b
cmp #>$000400,a
tge y1,b
move #$0,a
tge x0,a
move b,@v_t2^r1
move a,@d_t2^r1.
''',
    'FRONT': '''
move r6,x1
move @v_dg,a
move @d_dg,x0
mac x1,x0,a
move n6,x1
mac x1,x0,a | a,x1
move x:(r0)+,x0
tfr x0,a | a,n7
mac x1,x0,a | b,@g^r2
add y1,a | x:(r0)-,y1
nop
tfr y1,a | a,x:(r0)+
mac y1,x1,a
add y0,a | @dz0^r1,y0
move x:(r7+&dw1),x1
tfr x0,a | a,x:(r0)+
add y1,a | #>$24c882,x0
asr a | #$80,y1
sub y1,b | @dz1^r1,y1
sub y1,a | a,@dz0^r2
tfr y0,b | b,y0
move @v_S,a a,y1
mac x0,y1,b | @d_S,x0
move r6,y1
mac x0,y1,a | b,@dz1^r2
add x1,b | @kosc,x1
asr b | a,n1
move @v_c2,a
move @d_c2,x0 b,y:(r5)
mac x0,y1,a | @v_e,b
move @d_e,x0
mac x0,y1,b | @sx^r1,a a,y1
move @cy^r1,x0
mac -x1,x0,a | b,n0
tfr y0,b | r5,r4
tfr x0,a | a,x0
mac x1,x0,a | x0,@sx^r2
asr #$2,b,b
mpy x0,y1,a | a,x1
mpy y1,x1,b | b,n5
tfr y1,a | a,x0
add x0,a | x1,@cy^r2
tfr y1,b | b,x1
add x1,b | a,@ct0^r2
tfr y1,a | @pct,r5
sub x0,a | b,@ct1^r2
mpy y0,y0,b | n0,x0
tfr y1,a | a,@ct2^r2
sub x1,a | b,y1
move n5,x1
mpy y1,y0,a | a,@ct3^r2
sub a,b | @rold,y0
asl b | #>$7fffff,a
add y1,b | n1,y1
sub b,a | x:(r5),b
mac y0,x0,b | @kold,y0
tfr y1,a | a,n3
mpy y1,y0,b | @rn0,x0 b,y0
mac -y1,y0,a | n0,y1
sub b,a | @ct0^r1,b b,y0
mac x0,y1,b | @llo,x0
mac -x1,y0,a | #>$001000,x1
cmp x1,a | @pb0,b b,y1
tlt x1,a
move n5,x1
add x1,b | @lwo,a a,y0
mac y0,x0,a | n1,x1
move @kn0,x0 b,y0
mpy x1,x0,b | a1,n4
move a0,a1
lsr a | b,x0
mpy y0,x0,b | #>$001000,x0
tfr x1,a | a1,y0
mac -y1,x1,a | b,y1
sub y1,a | (r4)+n4
cmp x0,a | @rn1,x1 y:(r4)+,y1
tlt x0,a
tfr y1,b | @ll0,x0
mac -y1,y0,b | y:(r4)-n4,y1
mac y1,y0,b | @lw0,a a,y1
mac x0,y1,a | n0,x0
move @ct1^r1,b b,y1
mac x1,x0,b | a1,n4
move n1,x1
tfr x1,b | @ll1,x0 b,y0
mac -x1,y0,b | a0,a1
lsr a | (r4)+n4
move @lw1,b b,y0
mac y0,x0,b | @rn2,x0 y:(r4)+,y0
tfr y0,a | a1,x1
mac -x1,y0,a | y:(r4)-n4,y0
mac x1,y0,a | b1,n4
move n0,x1
move a,@yv0^r2
move b0,b1
lsr b | (r4)+n4
move @ct2^r1,a y:(r4)+,y0
mac x1,x0,a | b1,x0
tfr y0,b | n5,x1
mac -y0,x0,b | @pb2,a a,y0
add x1,a | y:(r4)-n4,x1
mac x1,x0,b | @kn2,x1
move n1,x0
mpy x1,x0,b | b,@yv1^r2
tfr x0,a | a,x1
mac -y0,x0,a | b,x0
mpy x1,x0,b | @ll2,x1
move #>$001000,y0
move b,x0
sub x0,a | n0,x0
cmp y0,a | @ct3^r1,b
tlt y0,a
move @rn3,y0
mac y0,x0,b | @lw2,a a,y0
mac x1,y0,a | n1,x1
tfr x1,b | @ll3,x0 b,y0
mac -x1,y0,b | a1,n4
move a0,a1
move @lw3,b b,y0
mac y0,x0,b
move (r4)+n4
lsr a | y:(r4)+,x0
move y:(r4)-n4,y0
move b1,n4
tfr x0,a | a1,x1
mac -x1,x0,a | b0,b1
mac x1,y0,a | #$4,n5
lsr b | (r4)+n4
move a,@yv2^r2 y:(r4)+,y0
tfr y0,b | b1,x1
mac -x1,y0,b | y:(r4)-n4,y0
mac x1,y0,b
move (r5)+n5
move b,@yv3^r2
tfr y1,b | x:(r5),x0
sub x0,b | x:(r5),a
move n3,x0
move b,x1
mac x1,x0,a
nop
move a,x:(r5)
''',
    'BACK': '''
move r4,r5
move r2,r4
move r6,x1
move @v_clp,a
move @d_clp,y0
mac x1,y0,a | @v_G,b
move @d_G,y0
mac x1,y0,b | @lp0^r4,x1
tfr x1,a | @yv0^r1,x0 a,y1
mac -y1,x1,a | b,n0
mac x0,y1,a | @lp1^r4,x0
tfr x0,b | @yv1^r1,y0
sub x1,a | a,@lp0^r2
mac -x0,y1,b | @dce0^r4,a0
mac y1,y0,b | @RDC,x1
move @yv2^r1,y0
sub x0,b | b,@lp1^r2
move @dce1^r4,b0
move @dc0^r4,x0
mac x1,x0,a | @dc1^r4,x0
mac x1,x0,b | @lp2^r4,x0
move a0,@dce0^r2
move b0,@dce1^r2
tfr x0,a | a,@dc0^r2
mac -x0,y1,a | b,@dc1^r2
move @lp3^r4,x1
tfr x1,b | @yv3^r1,x0
move (r1)+
move (r1)+
move (r1)+
mac -y1,x1,b | (r1)+
mac y1,y0,a | n0,y0
mac x0,y1,b | @dc0^r1,x0
mpy y0,x0,a | a,@lp2^r2
asl #$4,a,a
move @dc1^r1,y1
mpy y1,y0,a | b,@lp3^r2 a,y0
asl #$4,a,a
mpy y0,y0,b | #$9,n2
move a,x0
mpy x0,x0,a | @K0^r4,x1 b,y1
mpy y1,y0,b | @K1^r4-,y1
mpy x1,y0,a | a,y0
mpy y0,x0,b | b,y0
mac -y1,y0,a | (r2)+n2
mpy x1,x0,b | @lp2^r1,x1 b,y0
mac -y1,y0,b | @lp3^r1,x0 a,y1
tfr y1,a | n0,y0
mpy x1,y0,b | b,x1
add x1,a | (r6)+n6
asl #$4,b,b
mpy y0,x0,a | a,n3
asl #$4,a,a
tfr y1,b | b,x0
mpy x0,x0,a | a,y0
sub x1,b | @K0^r4,y1
mpy y0,y0,a | a,x1
mpy x1,x0,b | b,n5
mpy x0,y1,a | a,x1
mpy x1,y0,b | b,x1
move @K1^r4.,x0
mac -x1,x0,a | b,x1
mpy y1,y0,b | n3,y1
mac -x1,x0,b | a,x1
move n5,y0
tfr x1,b | b,x0
add x0,b | x1,a
sub x0,a | (r1)+
tfr y1,b | b,x1
add x1,b | (r1)+
tfr y0,a | a,x0
add x0,a | b,@f0^r2
tfr y1,b | @v_j1,y1
sub x1,b | a,@f1^r2
tfr y0,a | @d_j1,y0
sub x0,a | b,@f2^r2
move @odd,b
tst b | a,@f3^r2
''',
    'BOUT': '''
move x:(r0)+,x0
tfr x0,b | n7,x1
mac x1,x0,b | x0,a
add y1,b | x:(r0)-,x0
add x0,a | r1,r2
tfr x0,b | b,x:(r0)+
asr a | @dw0^r1,y1
mac x1,x0,b | @dw1^r1,x0
sub x0,a | a,@dw0^r2
move r6,x0
add y0,b | @v_dk,a a,y0
move @d_dk,x1
mac x1,x0,a | b,x:(r0)+
tfr y1,b | #>$61f738,y1
mac y1,y0,b | a,n0
move @v_prel,a
move b,@dw1^r2
move @d_prel,y1
mac x0,y1,a | @rmode,b
tst b | r5,r4
''',
    'FWD': '''
move a,y0
mpyi #>$NPRE,y0,a
sub #$5,a
move (r1)+
move a1,n4
move (r2)+
move (r2)+
move a0,a1
lsr a | (r4)+n4
move y:(r4)+,y0
tfr y0,a | a1,y1
mac -y1,y0,a | y:(r4)-n4,y0
mac y1,y0,a | (r1)+
move (r4)+
move a,x0
''',
    'REV': '''
move #>$WMIN,y0
cmp y0,a | @rho^r1,b
tlt y0,a
sub #>$WFOUR,a
move @drho^r1,y1
add y1,b | a,y0
mpyi #>$NPRE,y0,a
move b1,x1
tfr x1,a | a1,y1
lsr a | x1,b
abs b | x1,@rho^r2
move a1,x0
mpy x0,y1,b | b,y0
sub #$7,b
tfr x1,a | #$40,x0
lsr a | b1,n4
eor x0,a | b0,b1
lsr b
mpy y0,y0,a | a1,x0
move (r4)+n4
move b1,x1
mpy x0,y1,b | a,x0 y:(r4)+,y1
sub #$8,b
mac -y0,x0,a | y:(r4)-n4,y0
asl a | b1,n4
add x0,a | b0,b1
lsr b
tfr y1,a | a,n5
mac -y1,x1,a | (r4)+n4
mac x1,y0,a | y:(r4)+,y1
tfr y1,b | b1,x1
mac -y1,x1,b | a,y0
tfr y0,a | y:(r4)-n4,x0
mac x1,x0,b
sub b,a
move n5,x1
move a,y0
mac x1,y0,b
move (r2)+
move b,x0
''',
    'REST': '''
move n1,x1
move @sg0,a
move @Ac0,y1
mac y1,x1,a | @v_gap,b
move r6,y1
move a1,n4
move @d_gap,y0
mac y1,y0,b | a0,a1
move n0,y1
lsr a | (r4)+n4
mpy x0,y1,b | b,n2
move @dcinx^r1,x0 y:(r4)+,y0
tfr y0,a | a1,y1
mac -y1,y0,a | y:(r4)-n4,x1
mac y1,x1,a | b,@dcinx^r2
sub x0,b | @stP,n5
move @dcine^r1,b0
move @dcin^r1,x1 a,y1
maci #>$RDCIN,x1,b
move (r5)+n5
move b0,@dcine^r2
move b,@dcin^r2 b,y0
mpyi #>$INJ,y0,b
move @f0^r1,a
tfr y1,b | b,n0
move n0,x0
add x0,a | n2,y0
mac y1,y0,a | @stA0,n5
move n2,x0
move @Ac1,x1 a,y1
mac -y1,y0,b | n1,y1
move @sg1,a a,y:(r5)+n5
mac y1,x1,a | @stL0,n5
move n1,x1
move a1,n4
move a0,a1
lsr a | b,@f0^r2 b,y:(r5)+n5
move @Ac2,y1
move (r4)+n4
move @sg2,b y:(r4)+,y0
mac y1,x1,b | a1,y1
tfr y0,a | n0,x1
mac -y1,y0,a | y:(r4)-n4,y0
mac y1,y0,a | b1,n4
move b0,b1
lsr b | @f1^r1,a a,y1
add x1,a | @stA1,n5
mac x0,y1,a | (r4)+n4
move b1,y0
tfr y1,b | a,x1 y:(r4)+,y1
mac -x1,x0,b | @Ac3,x0 a,y:(r5)+n5
tfr y1,a | @stL1,n5
mac -y1,y0,a | y:(r4)-n4,x1
mac x1,y0,a | b,@f1^r2
move n1,y0
move @sg3,b b,y:(r5)+n5
mac y0,x0,b | @stA2,n5
move @f2^r1,a a,y0
move b1,n4
move n0,y1
add y1,a | n2,y1
mac y1,y0,a | b0,b1
lsr b | (r4)+n4
tfr y0,a | a,x1 a,y:(r5)+n5
mac -y1,x1,a | y:(r4)+,y0
tfr y0,b | b1,x0
mac -y0,x0,b | y:(r4)-n4,y0
mac y0,x0,b | @stL2,n5
move n0,y1
move @f3^r1,b b,y0
add y1,b | n2,x0
mac y0,x0,b | a,@f2^r2 a,y:(r5)+n5
move @stA3,n5
tfr y0,a | b,y0
mac -y0,x0,a | @px,r4
move #$9,n4
move a,@f3^r2 b,y:(r5)+n5
move @stL3,n5
move @f3^r4-,y0
move @f2^r4-,x0
move @f1^r4-,b
sub x0,b | @env^r1,x0 a,y:(r5)+n5
asr b | @f0^r4-,a
sub y0,a | (r4)-n4
asr a | @lp3^r4-,x1
sub x1,b | @lp2^r4-,y1
sub y1,a | @dc1^r4-,x1
add x1,b | @dc0^r4-,y1
add y1,a | r6,y0
abs b | b,n5
abs a | a,x1
add b,a | @v_t1,b
sub x0,a | @d_t1,y1
mac y1,y0,b | @pj,r4
tfr x0,a | @tlL^r1,x0 a,y1
maci #>$KENV,y1,a
tfr x1,b | b,n2
sub x0,b | a,@env^r2
move @v_t2,a
tfr x0,b | @d_t2,x0 b,y1
maci #>$KTLO,y1,b
mac y0,x0,a | @txL^r1,x0
move b,@tlL^r2 b,y1
tfr x1,a | a,n7
sub x0,a | @v_t0,b
move @d_t0,x0
mac y0,x0,b | @thL^r1,x0 a,y0
mpyi #>$THG,y0,a
maci #>$THC,x0,a
move b,n0
move a,x0
move n7,y0
mpy y0,x0,b | n2,y0
mac y1,y0,b | n0,y1
mac y1,x1,b | x1,@txL^r2
asl #$6,b,b
move a,@thL^r2
move @i0L^r1,b b,y0
tfr y0,a | @i1L^r1,x1
sub x1,a | y0,@i0L^r2
move @v_j1^r4.,y1
tfr y0,a | a,x0
maci #>$HB0,x0,b
sub y1,a | @i2L^r1,x0
sub x0,b | b,@i1L^r2
move @j0L^r1,a a,y1
maci #>$HB1,y1,a
move n5,x0
tfr x1,a | a,@v_j1^r4 b,y1
maci #>$HB2,y1,a
tfr x0,b | @tlR^r1,x1
sub x1,b | a,@i2L^r2 a,y1
tfr x1,a | y1,n4
tfr x0,b | @txR^r1,x1 b,y1
sub x1,b | y0,@j0L^r2
maci #>$KTLO,y1,a
move @thR^r1,x1 b,y1
mpyi #>$THG,y1,b
maci #>$THC,x1,b
move n7,x1
move a,@tlR^r2 b,y1
move x0,@txR^r2
mpy y1,x1,a | b,@thR^r2 a,y1
move n2,y0
mac y1,y0,a | n0,x1
mac x1,x0,a | @i0R^r1,b
asl #$6,a,a
move #$RLEN,n3
move @i1R^r1,x1 a,y1
tfr y1,a | y1,@i0R^r2
sub x1,a | (r6)+n6
move (r3)-n3
tfr y1,a | @i2R^r1,x0 a,y0
maci #>$HB0,y0,b
move @d_j1^r4.,y0
sub y0,a | b,@i1R^r2
sub x0,b | @dp,x0
move @j0R^r1,a a,y0
maci #>$HB1,y0,a
move r7,r1
tfr x1,a | a,@d_j1^r4 b,y0
maci #>$HB2,y0,a
move @g^r1,b
move a,@i2R^r2 a,y0
move y1,@j0R^r2
move r7,r2
add x0,b | n4,y1
''',
}

def words(name):
    """the r3 stream of a block"""
    return re.findall(r'@(\w+)(?![\w^])', BLOCKS[name])


# r1 reads and r2 writes these in this order, arm A up to lp3 and f0..f3, arm B from dw0
RW = ['g', 'dz0', 'dz1', 'sx', 'cy', 'ct0', 'ct1', 'ct2', 'ct3', 'yv0', 'yv1', 'yv2', 'yv3',
      'lp0', 'lp1', 'dce0', 'dce1', 'dc0', 'dc1', 'lp2', 'lp3', 'K0', 'K1',
      'dw0', 'dw1', 'rho', 'drho', 'dcinx', 'dcine', 'dcin', 'f0', 'f1', 'f2', 'f3', 'env',
      'tlL', 'txL', 'thL', 'i0L', 'i1L', 'i2L', 'j0L', 'tlR', 'txR', 'thR', 'i0R', 'i1R', 'i2R', 'j0R']
CALL = ['head', 'left', 'clr', 'frac', 'grp', 'jy', 'sigt', 'us', 'rng', 't_S', 'u_S']
STREAM = ['dp'] + [w for n in ('FRONT', 'BACK', 'BOUT', 'REST') for w in words(n) if w != 'dp']
LAYOUT = RW + CALL + STREAM
assert len(LAYOUT) == len(set(LAYOUT)) <= 0x84, len(LAYOUT)
X = {n: i for i, n in enumerate(LAYOUT)}
PARAMS = ['S', 'G', 'clp', 'c2', 'e', 'gap', 'prel', 't0', 't1', 't2', 'dg', 'dk']
# words arm A rewrites before it reads them: scratch for the knob code; ct0 holds S for arm B across two calls
TEMPS = {'tt': 'ct1', 'tm': 'ct2', 'tc': 'ct3', 'Ssv': 'ct0'}
LAST = len(LAYOUT) - 1


def addr(name):
    return X[TEMPS.get(name, name)]


M_WET = 3.5                       # wet makeup before tilt
CON = {'NPRE': hx(-PRE)[1:], 'WMIN': fq(W_MIN / PRE)[1:], 'WFOUR': fq(4.0 / PRE)[1:], 'RDCIN': fq(RDCIN)[1:],
       'INJ': fq(INJ / 4)[1:], 'KENV': fq(KENV)[1:], 'KTLO': fq(KTLO)[1:], 'THG': fq(THG)[1:], 'THC': fq(THC)[1:],
       'HB0': fq(HB[0])[1:], 'HB1': fq(HB[1])[1:], 'HB2': fq(HB[2])[1:], 'RLEN': '%x' % len(STREAM),
       # the knob laws
       'KNOB': fq(64.0 / 127.0)[1:], 'KTILT': fq(128.0 / 63.0 / 4.0)[1:], 'ONE': fq(ONE)[1:],
       'EXP0': fq(EXP[0])[1:], 'EXP1': fq(EXP[1])[1:], 'EXP2': fq(EXP[2])[1:], 'EXP3': fq(EXP[3])[1:],
       'SIN0': fq(SINP[0] / 2)[1:], 'SIN1': fq(SINP[1] / 2)[1:], 'SIN2': fq(SINP[2] / 2)[1:],
       'SZK': fq(0.75)[1:], 'DCS': fq(0.8)[1:], 'DCW': fq(0.6)[1:], 'DCT': fq(2.0 / 3.0)[1:],
       'GAPK': fq(0.8 / 0.3 / 4.0)[1:], 'GAPX': fq(0.8)[1:], 'DM0': fq(0.3)[1:], 'DMK': fq(1.0 / 0.7 / 2.0)[1:],
       'CLP1': fq(1 - CLP_MIN)[1:], 'CLP0': fq(CLP_MIN)[1:], 'CYC': fq(0.45)[1:],
       'SPDK': fq(1.125 / 2)[1:], 'SPDO': fq(1.125)[1:], 'KOSC': fq(2 * math.pi * 256 / FT)[1:], 'SHK': fq(-0.75)[1:],
       'DPK': hx(2 * round((1 << 24) * 256 / FT))[1:], 'DPS': hx(2 * round((1 << 24) * 64 / (0.75 * L[2])))[1:],
       'PRK': fq(PRE_OCT / 8)[1:], 'DMX': fq(D_MAX / PRE)[1:], 'ULO': fq(U_WMIN)[1:], 'UHI': fq(U_DMAX)[1:],
       'PRN': fq(-PRE_OCT / 8)[1:], 'DRH': hx(round((1 << 25) / 154.0))[1:], 'TSCALE': fq(M_WET / 64.0)[1:]}
POINT = {'px': 'f3', 'pj': 'v_j1'}     # words that hold the place of another


def scheduled(name, r1=None):
    """a block of BLOCKS as assembler lines. Every named access is checked: where its pointer
    stands is followed through the block (at) and must be that word's place in the layout."""
    at, step = {'r1': addr(r1)} if r1 else {}, {}
    for l in BLOCKS[name].strip().split('\n'):
        if l == 'nop':          # the chip's own interlock waits here
            continue
        names = []

        def ref(mo):
            w, r, post = mo[1], mo[2] or 'r3', mo[3] or ''
            names.append(w)
            assert at.get(r, addr(w)) == addr(w), (name, l, r, LAYOUT[at[r]])
            at[r] = addr(w) + {'': 1, '-': -1, '.': 0, 'n': step.get('n' + r[1], 0)}[post]
            return 'x:(%s)%s' % (r, {'': '+', '-': '-', '.': '', 'n': '+n' + r[1]}[post])
        t = re.sub(r'x:\(r7\+&(\w+)\)', lambda q: m(q[1]), l)
        t = re.sub(r'@(\w+)(?:\^(r\d)([-.n]?))?', ref, t)
        for r, sign, n in re.findall(r'(?<!:)\((r\d)\)([+-])(n\d)?', l):     # a pointer stepped alone
            by = step.get(n) if n else 1
            if r in at and by is not None:
                at[r] += by if sign == '+' else -by
            else:
                at.pop(r, None)
        for src, dst in re.findall(r'(\S+),([rn]\d)\b', l):                   # a pointer or a step loaded
            to = at if dst[0] == 'r' else step
            to.pop(dst, None)
            if src == 'r7':
                to[dst] = 0
            elif src in at:
                to[dst] = at[src]
            elif src[1:] in POINT:
                to[dst] = addr(POINT[src[1:]])
            elif re.fullmatch(r'#>?\$[0-9a-f]+', src):
                n = int(src.split('$')[1], 16)
                to[dst] = n - (n >> 23 << 24)
        for k, v in CON.items():
            t = re.sub(r'\$%s\b' % k, '$' + v, t)
        head, _, par = t.partition(' | ')
        mn, _, args = head.partition(' ')
        moves = args.split()
        if not par and len(moves) > 1:
            args, par = moves[0], ' '.join(moves[1:])
        op(mn, args, '  '.join(par.split()), ' '.join(names))


def B_(text):
    """'mnemonic args | parallel ; comment' lines"""
    for l in text.strip('\n').split('\n'):
        l = l.strip()
        if not l:
            continue
        if l.startswith(';'):
            L_(l)
            continue
        if l.endswith(':'):
            lab(l[:-1])
            continue
        code, _, com = l.partition(' ;')
        ins_, _, par = code.partition('|')
        t = ins_.split()
        op(t[0], t[1] if len(t) > 1 else '', '  '.join(par.split()) if par else '  '.join(t[2:]), com.strip())


INLOOP = [False]


def m(name):
    a = addr(name)
    if INLOOP[0] and a >= 0x40:
        return 'x:(r6+$%x)' % (a - 0x40)
    return 'x:(r7+$%x)' % a


def mi(name):
    """indexed: r2 = r7 + j"""
    a = addr(name)
    assert 0 <= a <= 63, name
    return 'x:(r2+$%x)' % a


def X_(name):
    a = addr(name)
    return 'x:(r7+$%x)' % a if a < 0x40 else 'x:(r6+$%x)' % (a - 0x40)


def LUA(name, reg):
    a = addr(name)
    if a < 0x40:
        return 'lua     (r7+$%x),%s' % (a, reg)
    assert INLOOP[0], ('outside the loop r6 is the knob pointer', name)
    return 'lua     (r6+$%x),%s' % (a - 0x40, reg)


out = []
def e(s=''):
    out.append(s)


def mv(src, dst, comment=''):
    e(('        move    %-24s%s' % (src + ',' + dst, ('; ' + comment) if comment else '')).rstrip())


def ins(op, args='', comment=''):
    e(('        %-8s%-24s%s' % (op, args, ('; ' + comment) if comment else '')).rstrip())


def lab(n):
    e(n + ':')


def L_(s):
    """emit a raw line (already formatted)."""
    out.append(s)


def op(mn, args='', par='', comment=''):
    text = '        %-8s%-14s%s' % (mn, args, ('  ' + par) if par else '')
    if comment:
        text = '%-48s; %s' % (text, comment)
    out.append(text.rstrip())


def imm(v):
    return '#>%s' % (fq(v) if isinstance(v, float) else hx(v))


ONEQ = ONE
HALF_SAT = (0.375 / 8, 0.125 / 8)       # the saturator stores s/8: the matrix then yields f/4, the allpasses' quarter scale


def interp_read(P, Q, comment=''):
    """P1:P0 = ring offset (integer:fraction), Q >= 0 holds a value with Q2 = 0.
    -> P = linear interpolation. Clobbers Q, x0, y0, y1, n5, r4."""
    op('move', '%s1,n5' % P)
    op('move', '%s0,%s1' % (P, Q), comment='the fraction into a clean accumulator')
    op('lua', '(r5+n5),r4')
    op('lsr', Q, 'y:(r4)+,y1', 'psi ; s0')
    op('move', '%s,x0' % Q, 'y:(r4),y0', 'psi ; s1')
    op('mpy', 'y0,x0,%s' % P)
    op('mac', '-x0,y1,%s' % P)
    op('add', 'y1,%s' % P, comment=comment or 's0 + psi (s1 - s0)')


# ---- header, init ---------------------------------------------------------------
# =====================================================================================
e('; CYCLES_FORWARD_BRANCHES')
e('; E-Verb (everb): a four-line modulated feedback delay network reverb for FX2,')
e('; written from Tom Erbe, "Building the Erbe-Verb: Extending the Feedback Delay')
e('; Network Reverb for Modular Synthesizer Use", ICMC 2015 (CC BY 3.0). Original')
e('; implementation; no code, constants or tables from any other reverb.')
e('; Generated by generate.py in this folder; edit that file, not this one.')
e(';')
e('; Per frame pair (44.1 kHz): L+R -> elliptic halfband decimator -> one tank tick at')
e('; 22.05 kHz -> halfband interpolator -> equal-power mix with the untouched dry')
e('; frames. Tank tick: pre-delay or reverse -> four lines, each an in-loop allpass')
e('; (diffusion) into a modulated delay, absorb low-pass, decay gain and cubic')
e('; saturation, into a 4x4 Hadamard matrix and back. Taps: line outputs and the')
e('; allpass outputs (early reflections), then three-band tilt and wet gain.')
e('; Even frames (A) read the tank, odd frames (B) write it: the two arms are a')
e('; MODEFORK, so cycle_count.py prices each frame at the dearer arm.')
e(';')
e('; Ring: the first %d words of the 16K Y allocator buffer, one head r5 (m5 = %d),' % (RING, RING - 1))
e('; segments below it:')
for k, v in seg.items():
    e(';   %-5s writes at r5%+6d' % (k, v))
e(';   %d of %d words.' % (RING_USED, RING))
e('; X block r7+0..%d, every word cleared by init:' % LAST)
row = ''
for k, v in sorted(X.items(), key=lambda kv: kv[1]):
    item = '%d %s' % (v, k)
    if len(row) + len(item) > 72:
        e(';   ' + row.rstrip(' ,'))
        row = ''
    row += item + ', '
if row:
    e(';   ' + row.rstrip(' ,'))
e('')

# ---- init ---------------------------------------------------------------------------
lab('init')
mv('#>$ffffff', 'm4')
mv('r7', 'r4')
ins('clr', 'a')
ins('do', '#$84,>ev_izro')
mv('a', 'x:(r4)+')
lab('ev_izro')
ins('nop')
mv('x:>$213', 'r4', "this instance's allocator entry")
mv('x:(r4)', 'a')
mv('a', m('head'))
mv('#>%s' % hx(CLR_WAIT), 'a', '%d dry calls, the last %d clear 128 words each' % (CLR_WAIT, CLR_CALLS))
mv('a', m('clr'))
mv('#>%s' % fq(0.95), 'a', 'quadrature oscillator amplitude')
mv('a', m('cy'))
mv('#>$5a5a5b', 'a', 'grain generator seed')
mv('a', m('rng'))
mv('#>%s' % fq(ONE), 'a', 'the reverse duck starts open')
mv('a', m('v_dk'))
mv('#$80', 'a', 'the grain clock counts a quarter turn from -1 up to 0')
mv('a', m('g'))
mv('#$40', 'a')
mv('a', m('pb2'), 'phase offsets of the glides on lines 0 and 2')
ins('lua', '(r7+$%x),r4' % addr('ct0'))
mv('#>%s' % hx(seg['ln0']), 'a', 'line 0 is the first to keep an old head')
mv('a', m('lwo'))
mv('#>%s' % hx(-L[0]), 'a')
mv('a', m('llo'))
mv('r4', m('pct'))
# the constants of the streams, in place (the ring offsets: every head read before leaves r4 one word up)
CONST = {'K0': q23(HALF_SAT[0]), 'K1': q23(HALF_SAT[1]), 'RDC': q23(RDC), 'stP': seg['ap0'] - 5}
for i in range(4):
    CONST['ll%d' % i] = -L[i]
    CONST['lw%d' % i] = seg['ln%d' % i] - i - 1
    CONST['Ac%d' % i] = -A[i]
    CONST['sg%d' % i] = seg['ap%d' % i] - 7 - i
    CONST['stA%d' % i] = seg['ln%d' % i] - seg['ap%d' % i]
    CONST['stL%d' % i] = (seg['ap%d' % (i + 1)] if i < 3 else 1) - seg['ln%d' % i]
todo = sorted((addr(n), n) for n in list(CONST) + list(POINT))
ins('lua', '(r7+$%x),r4' % addr('K0'))
here = addr('K0')
for a_, n in todo:
    if a_ - here > 3:
        mv('#$%x' % (a_ - here), 'n4')
        ins('nop')
        ins('nop')
        ins('nop')
        e('        move    (r4)+n4')
    else:
        for _ in range(a_ - here):
            e('        move    (r4)+')
    if n in CONST:
        mv('#>%s' % hx(CONST[n]), 'a', n)
        mv('a1', 'x:(r4)+')
    else:
        mv('r7', 'a', n)
        ins('add', '#>$%06x,a' % addr(POINT[n]))
        ins('nop')
        mv('a1', 'x:(r4)+')
    here = a_ + 1
ins('rts')
e('')

# ---- proc entry: ring clearing, re-base, knob targets --------------------------
# Clearing, re-basing the smoothed values, then one knob group per main call.

def K_(k):
    return 'x:(r6+$%x)' % k if k else 'x:(r6)'


lab('proc')
op('move', 'a1,n0', comment="the dispatcher's flag: nonzero for a block's main call, 0 for a split sub-call")
L_('; Bounded clearing, 128 words per call: dry until the ring is clean.')
op('move', '%s,a' % m('clr'))
op('tst', 'a')
op('beq', 'ev_ready')
op('sub', '#$1,a')
op('move', 'a,%s' % m('clr'))
op('cmp', '#>%s,a' % hx(CLR_CALLS))
op('bge', 'ev_clrx', comment='a dry call that clears nothing')
op('asl', '#$7,a,a')
op('move', '%s,x0' % m('head'), comment='the head stays at the ring start until the clear is done')
op('add', 'x0,a')
op('move', 'a,r4')
op('move', '#>%s,m4' % hx(RING - 1), comment='the first clearing call wraps two words to the ring start')
op('clr', 'a')
op('do', '#128,>ev_clrd')
op('move', 'a,y:(r4)+')
lab('ev_clrd')
op('nop')
op('move', '#>$ffffff,m4')
lab('ev_clrx')
op('rts')
lab('ev_ready')
L_('; Smoothed values run v + delta*frac through a call (frac +1/32 per frame). Each call')
L_('; moves v to where the last one stopped; a main call then reads one of four knob')
L_('; groups and sets those deltas to (target - v)/8. Values glide continuously, split')
L_('; calls included, and every slope is refreshed every fourth block.')
L_('; SIZE glides every delay, so its own glide is second order: u += (t - u)/8 follows the')
L_('; target and the slope (u - v)/8 follows u, both on every call. A slope that changed only')
L_('; every fourth block would step the pitch of every line there (a block-rate zipper).')
op('move', '#>$ffffff,m1')
op('move', '#>$ffffff,m2')
scheduled('FOLD')
op('move', 'n0,a')
op('tst', 'a')
op('beq', 'ev_loop', comment='a split sub-call continues the ramps')
B_(f'''
move {m('grp')},a
add #$1,a
and #>$000003,a
move a1,x0
move a1,{m('grp')}
btst #1,x0
bcs ev_grhi
btst #0,x0
bcs ev_gr1
''')

# ---- group 0: SIZE, DCY (each with its envelope amount) ------------------------------
B_(f'''
ev_gr0:
; envelope amounts: EDCY (slot 9), ESIZ (slot 10), (v - 64)/63 each; envn = min(1, 4 env)
; SIZE (slot 0): u + ESIZ env in [0,1] -> S = 2^(-6(1-u)), six octaves: the target every call glides toward
; DCY (slot 1): u + EDCY env; g = 1 - (1 - 1.2u)^2 to 100% at u = 5/6, then 1.2u to 120%; G = 2g/3 drives
; the saturator. EDCY may lengthen the decay up to u = 0.75 (DCY 95, g = 0.99) but never into the sustain
; zone: only DCY itself goes there. u = min(u + EDCY env, max(u, 0.75))
''')
scheduled('KG0')
B_(f'''
bra ev_loop
ev_grhi:
btst #0,x0
bcs ev_gr3
''')

# ---- group 2: PRE, the reverse rate, REV --------------------------------------------------
L_('; PRE (slot 7): D = 154 * 2^(%.2fu) samples (7..250 ms), as a fraction of %d, at most %d (%d ms, from PRE %d)'
   % (PRE_OCT, PRE, D_MAX, D_MAX / FT * 1000, math.ceil(127 * math.log2(D_MAX / 154.0) / PRE_OCT)))
L_('; reverse heads advance 2/W of the window per tick: drho = 2^25/154 * 2^(-%.2f max(u, u42))' % PRE_OCT)
B_('ev_gr2:')
scheduled('KG2')
B_(f'''
; REV (slot 8): a change ducks the pre-delay output, switches at silence, reopens
move x:(r6+$d),a
and #>$ff0000,a
move #>$1,x0
move a1,y0
tfr y0,a
tst a
tne x0,a ; requested mode
move {m('rmode')},x0
move {m('v_dk')},y1
cmp x0,a
beq ev_rvok
move a,x1
tfr y1,b
cmp #>$002000,b
bge ev_rvdk
move x1,{m('rmode')} ; closed: switch
clr a
move a,{m('rho')}
ev_rvdk:
clr b
bra ev_rvup
ev_rvok:
move #>{fq(ONE)},b
ev_rvup:
sub y1,b
asr #$3,b,b
move b,{m('d_dk')}
bra ev_loop
''')

# ---- group 1: ABSB, DPTH, SPD ----------------------------------------------------------
B_(f'''
ev_gr1:
; ABSB (slot 2): diffusion 0..0.8 up to 0.3, then damping d = (u-0.3)/0.7, absorb clp = 0.07 + 0.93 (1-d)^2
; DPTH (slot 3), t: below 0 cyclic c = 0.9 t^2; to 0.75 ergodic e = 0.9 (t/0.75)^2;
; above, shimmer s = (t-0.75)/0.25 of the grains glide up an octave, e = 0.9 (1-s)
''')
scheduled('KG1A')
B_(f'''
clr b ; t = x0, the cyclic depth now = y0
tfr x0,a
move b,{m('sigt')}
tst a
ble ev_erg0
cmp #>{fq(0.75)},a
bgt ev_shim
mpyi #>{fq(1.0 / 0.75 / 2.0)},x0,a
asl a
move a,x0 ; t/0.75
mpy x0,x0,a
move a,x0
mpyi #>{fq(0.9)},x0,b ; e
bra ev_erg0
ev_shim:
sub #>{fq(0.75)},a
asl #$2,a,a
move a,x0 ; s, limited at 1
; no new gliding grains until the cyclic depth has glided to exactly 0: a glide
; under a large cyclic offset would read ahead of its line
tfr y0,b
tst b
bne ev_sblk
move x0,{m('sigt')}
ev_sblk:
move #>{fq(0.9)},b
mpyi #>{fq(0.9)},x0,a
sub a,b ; e = 0.9 (1 - s)
ev_erg0:
; SPD (slot 4): f = 0.5 Hz 2^(9u): cyclic rotation and grain phase step; in the shimmer zone the grain
; lasts 0.75 L2 S ticks instead (SIZE sets it). Both steps are worked out side by side
''')
scheduled('KG1B')
B_('''
bra ev_loop
''')

# ---- group 3: MIX, TILT, the wet-off cleanup ------------------------------------------------
B_(f'''
ev_gr3:
; MIX (slot 5): equal power, wg = sin(pi m/2), dg = cos(pi m/2); 0 is the exact dry
move x:(r6+$5),x0
mpyi #>{fq(64.0 / 127.0)},x0,a
asl a
lua (r7+{'$%x' % addr('v_dg')}),r1
move a,x0
tst a
beq ev_mxz ; MIX 0: no wet gains or tilt to work out
; TILT (slot 6, SETUP A), t: lows below 250 Hz 2^(-2t) (+-12 dB), highs above 2 kHz 2^(4t)
; (-+24 dB), mids untouched: t0 = k wg, t1 = t0 (gL - 1), t2 = t0 (gH - 1), k = 3.5/64.
; A gain within 2^-13 of its target lands on it. The wet is never off here, so nothing to clear
''')
scheduled('KG3', r1='v_dg')
B_('''
bra ev_loop
ev_mxz:
; MIX 0: the dry gain glides to exactly 1 and every wet gain to 0 (the same targets the
; full path computes there, for less: MIX 0 must not be the dearest setting)
''')
scheduled('KM', r1='v_dg')
L_('; the wet fully off and settled: clear the interpolators, so MIX 0 is bit-exact dry')
B_(f'''
move {m('d_t0')},a
move {m('d_t1')},x0
or x0,a
move {m('d_t2')},x0
or x0,a ; a slope is 0 only when its gain has landed on 0
bne ev_loop
''')
op('move', 'a,%s' % m('v_j1'))
op('move', 'a,%s' % m('d_j1'))
op('lua', '(r7+$%x),r1' % addr('tlL'))
op('do', '#14,>ev_myi')
op('move', 'a,x:(r1)+')
lab('ev_myi')
# ---- the frame loop ----------------------------------------------------------------
# One loop pass is a frame pair: arm A reads the tank, arm B writes it.
K0, K2 = 0.75 * L[2] / L[0], 0.75


STEP = '$040000'                  # 1/32 a frame
B_(f'''
ev_loop:
move n7,a
asl #$12,a,a ; frames / 32: where this call's ramps end
move #>$ffffff,x0
move x0,m3
move a1,{m('frac')}
move x0,m6
move #>{hx(RING - 1)},x0
move x0,m5
move x0,m4
move {m('head')},r5
move #>{STEP},n6
move {m('odd')},a
move n6,r6 ; the ramp position
tst a
beq ev_even
; an odd split left arm B to run: point the streams at it and run it alone
move {m('v_dg')},a
move {m('d_dg')},x0
move n6,y1
mac x0,y1,a
move {m('Ssv')},n1
lua (r7+{'$%x' % addr('dw0')}),r1
move a,n7
move r7,r3
move #{'$%x' % addr(words('BOUT')[0])},n3
move {m('v_j1')},y1 ; last tick's path 1
move {m('d_j1')},y0
move (r3)+n3
bsr ev_armb
clr a
move a,{m('odd')}
move {m('frac')},a
sub #>{STEP},a
bra ev_pairs
ev_even:
move {m('i2L')},y1 ; last tick's path 0: this frame's wet
move {m('i2R')},y0
move r7,r3
move #{'$%x' % addr('dp')},n3
move r7,r1
move r7,r2
move (r3)+n3
move x:(r1)+,b ; g
move x:(r3)+,x0 ; dp
add x0,b
move {m('frac')},a
ev_pairs:
; a = the frames left / 32: whole pairs, then an odd one
move a1,{m('left')}
lsr #$13,a
move a1,n0
tst a
beq ev_nopr
tst b
bsr ev_run
ev_nopr:
move {m('left')},x0
btst #18,x0
bcc ev_done
move #>$1,a ; arm A alone; the flag turns it back at its end
move a,{m('odd')}
tst b
bsr ev_arma
move n1,{m('Ssv')}
ev_done:
move r5,{m('head')}
move {m('frac')},a
lsr #$12,a
move #>$ffffff,x0
move x0,m4
move a1,n7
move x0,m5
rts
ev_run:
do n0,>ev_end
ev_arma:
; ==== A: gp counts a quarter turn; at its end the next line keeps its old head and latches a random position
bmi ev_nlat
move #$80,x0
add x0,b
move {m('jy')},a
add #$1,a
move b,n0 ; the clock, back at the start of a quarter
and #>$000003,a
move {m('rng')},b ; xorshift 5/9/11 (full period on 24 bits)
move a1,x1
move b1,x0
move x1,{m('jy')} ; j
asl #$5,b,b
eor x0,b
asl #$15,a,a ; j quarter turns, in half steps
move b1,x0
move a1,{m('pb0')}
lsr #$9,b
eor x0,b
move #$40,x0
eor x0,a
move b1,x0
asl #$b,b,b
eor x0,b
move a1,{m('pb2')}
lua (r7+{'$%x' % addr('ct0')}),r4
move x1,n4
move b1,{m('rng')}
move (r4)+n4
btst #0,x1
move r4,{m('pct')}
bcs ev_lodd
''')


def latch(j):
    """line j keeps its old head; b1 = its new position"""
    B_(f'''
move {m('rn%d' % j)},x0
move x0,{m('rold')}
move b1,{m('rn%d' % j)}
move #>{hx(-L[j])},x0
move x0,{m('llo')}
move #>{hx(seg['ln%d' % j])},x0
move x0,{m('lwo')}
''')


def glide(j):
    B_(f'''
move {m('kn%d' % j)},x0
move x0,{m('kold')}
move a,{m('kn%d' % j)}
''')


B_(f'''
; lines 0 and 2: a gliding grain (position 0, flag bit set, its glide factor) or a static one
move b1,n1
and #>$000fff,b
move {m('sigt')},a
asl #$b,b,b
move b1,x0
cmp x0,a
bgt ev_shfl
move n1,b
lsr b ; static: a uniform position, flag clear
clr a
and #>$fffffe,b
bra ev_lpos
ev_shfl:
move #>{fq(K0)},a
btst #1,x1
bcc ev_lk0
move #>{fq(K2)},a
ev_lk0:
move #>$1,b
ev_lpos:
btst #1,x1
bcs ev_lln2
''')
glide(0)
latch(0)
B_('''
bra ev_ltch
ev_lln2:
''')
glide(2)
latch(2)
B_(f'''
bra ev_ltch
ev_lodd:
lsr b ; odd lines never glide
clr a
and #>$fffffe,b
move a,{m('kold')}
btst #1,x1
bcs ev_lln3
''')
latch(1)
B_('''
bra ev_ltch
ev_lln3:
''')
latch(3)
B_('''
ev_ltch:
move n0,b
ev_nlat:
; out = dry (1 + dg) + wet of the last tick; decimator path 0 and the pre-delay write; the ramps of S, c/2 and e;
; tau, w = 3 tau^2 - 2 tau^3; the quadrature oscillator and its four offsets; then the five heads:
; m = ct + e r, u = S - S m (- glide), offset = W - u L, linear interpolation. The old head comes first and
; fades out by 1 - w. A gliding line keeps u >= 2^-11. Reading a head leaves r4 one word up.
''')
scheduled('FRONT')
L_('; absorb lp += clp (x - lp); lines 0 and 1 then block DC (exact zero, no dead band); h = 16 G x,')
L_('; s/2 = (0.375 h - 0.125 h^3)/2, two lines side by side; 4x4 Hadamard')
scheduled('BACK')
B_('''
bne ev_tail
ev_armb:
; ==== B: out, decimator path 1, the duck and pre-delay ramps ====
''')
scheduled('BOUT')
B_('''
bne ev_rvrs
; forward: one head at D
''')
scheduled('FWD')
B_('''
bra ev_pred
ev_rvrs:
; reverse: two heads sweep back through W = max(D, 42 ms), smoothstep crossfade.
; head offset = -(2 + phase (W-4)), the phase a 24-bit wrap stepped 2/W per tick
''')
scheduled('REV')
B_('''
ev_pred:
; duck (REV switching), input DC block, qi = q/8 (the allpass inputs are quartered); allpass i: Wd at a_i S,
; W = v/4 + g Wd, y/4 = Wd - g W into the line; wet = taps + 0.5 (allpass outputs): L y0 - y3, R y1 - y2,
; x0 - x2 and x1 - x3; envelope; per channel tilt lo += k (w - lo), hi = bilinear high-pass,
; y = 64 (t0 w + t1 lo + t2 hi) and both halves of the interpolator; the next tick's grain clock
''')
scheduled('REST')
B_('''
ev_end:
rts
ev_tail:
rts
''')


labels = [l[:-1] for l in out if l.endswith(':') and not l.startswith(' ')]
for a_ in labels:
    for b_ in labels:
        assert a_ == b_ or not b_.startswith(a_), ('label prefix', a_, b_)
SIGNED = {('x0', 'x0'), ('y0', 'y0'), ('x1', 'x0'), ('y1', 'y0'), ('x0', 'y1'), ('y0', 'x0'), ('x1', 'y0'), ('y1', 'x1')}
for l in out:
    t = l.split(';')[0].split()
    if t and t[0] in ('mpy', 'mac', 'mpyr', 'macr'):
        ops = t[1].lstrip('-').split(',')
        assert (ops[0], ops[1]) in SIGNED, ('unsigned operand order', l)


TEXT = '\n'.join(out) + '\n'
if __name__ == '__main__':
    target = pathlib.Path(__file__).resolve().with_name('everb.asm')
    if '--write' in sys.argv:
        target.write_text(TEXT)
    elif '--check' in sys.argv:
        if target.read_text() != TEXT:
            sys.exit('everb.asm differs from generate.py: run python3 generate.py --write')
        print('everb.asm matches generate.py')
    else:
        sys.stdout.write(TEXT)
