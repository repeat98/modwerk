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

X = {}
def xa(name, addr):
    assert name not in X, name
    assert addr not in X.values(), (name, hex(addr))
    assert 0 <= addr <= 0x83, (name, hex(addr))
    X[name] = addr
LAYOUT = [
    # stream 1, arm A: r1 reads it and r2 writes it, in this order
    'dz0', 'dz1', 'gp', 'dp', 'jx', 'kosc', 'sx', 'cy', 'kn0', 'kn2',
    'ct0', 'rn0', 'll0', 'lw0', 'ct1', 'rn1', 'll1', 'lw1', 'ct2', 'rn2', 'll2', 'lw2', 'ct3', 'rn3', 'll3', 'lw3',
    'rold', 'kold', 'llo', 'lwo',
    'po0', 'pf0', 'po1', 'pf1', 'po2', 'pf2', 'po3', 'pf3', 'po4', 'pf4', 'jy',
    'yv0', 'yv1', 'yv2', 'yv3',
    'lp0', 'lp1', 'dce0', 'dce1', 'dc0', 'dc1', 'lp2', 'lp3', 'f0', 'f1', 'f2', 'f3',
    'jL0', 'wL', 'jL1', 'jR0', 'wR', 'jR1',
    # stream 3: the ramps (value, delta) in the order the two arms use them
    'v_dgm1', 'd_dgm1', 'v_S', 'd_S', 'v_c2', 'd_c2', 'v_e', 'd_e', 'v_clp', 'd_clp', 'v_G', 'd_G',
    'v_dk', 'd_dk', 'v_prel', 'd_prel', 'v_gap', 'd_gap', 'v_t0', 'd_t0', 'v_t1', 'd_t1', 'v_t2', 'd_t2',
    # stream 1, arm B
    'dw0', 'dw1', 'rmode', 'rho', 'drho', 'dcinx', 'dcine', 'dcin', 'env',
    'tlL', 'txL', 'thL', 'iL0', 'iL1', 'iL2', 'tlR', 'txR', 'thR', 'iR0', 'iR1', 'iR2',
    # per call
    'base', 'head', 'clr', 'ph', 'frac', 'left', 'grp', 'sigt', 'us', 'rng', 't_S', 'u_S', 'Ssv',
]
for i, n in enumerate(LAYOUT):
    xa(n, i)
nxt = len(LAYOUT)
PARAMS = ['S', 'G', 'clp', 'c2', 'e', 'gap', 'prel', 't0', 't1', 't2', 'dgm1', 'dk']
# B-arm and per-call temporaries share A-only words
TEMPS = {'tt': 'po0', 'tm': 'pf0', 'tc': 'po1'}   # knob code only: arm A rewrites them before it reads them
LAST = nxt - 1
assert nxt <= 0x84, hex(nxt)
assert X['v_dgm1'] == 0x3f


def addr(name):
    return X[TEMPS.get(name, name)]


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
M_WET = 3.5                       # wet makeup before tilt


def tilt_scale():
    return M_WET / 64.0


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
mv('a', m('base'))
mv('a', m('head'))
mv('#>%s' % hx(CLR_WAIT), 'a', '%d dry calls, the last %d clear 128 words each' % (CLR_WAIT, CLR_CALLS))
mv('a', m('clr'))
mv('#>%s' % fq(0.95), 'a', 'quadrature oscillator amplitude')
mv('a', m('cy'))
mv('#>$5a5a5b', 'a', 'grain generator seed')
mv('a', m('rng'))
mv('#>%s' % fq(ONE), 'a', 'the reverse duck starts open')
mv('a', m('v_dk'))
for i in range(4):
    mv('#>%s' % hx(seg['ln%d' % i]), 'a', 'line %d write offset' % i)
    mv('a', m('lw%d' % i))
    if i == 0:
        mv('a', m('lwo'))
    mv('#>%s' % hx(-L[i]), 'a', '-%d' % L[i])
    mv('a', m('ll%d' % i))
    if i == 0:
        mv('a', m('llo'), 'line 0 is the first to keep an old head')
mv('#>%s' % hx(X['ct0'] - X['kold']), 'a', 'ct_j seen from kold')
mv('a', m('jx'))
ins('rts')
e('')

# ---- proc entry: ring clearing, re-base, knob targets --------------------------
# Clearing, re-basing the smoothed values, then one knob group per main call.

def K_(k):
    return 'x:(r6+$%x)' % k if k else 'x:(r6)'


def upd(p, snap=False):
    """b = target; v_p is current (re-based): d_p = (t - v)/8, or with snap land on t
    when within 2^-13. One shared subroutine (ev_upd, ev_usn), v_p's offset in n1."""
    assert addr('d_' + p) == addr('v_' + p) + 1, p
    op('move', '#$%x,n1' % addr('v_' + p))
    op('bsr', 'ev_usn' if snap else 'ev_upd')


def ku(src, field='p1'):
    """a = knob/127 (Q23); also x0 = raw v/128."""
    if field == 'p1':
        op('move', '%s,x0' % src)
    else:
        op('move', '%s,a' % src)
        if field == 'hi':
            op('and', '#>$ff0000,a')
        else:
            op('and', '#>$00ff00,a')
            op('asl', '#$8,a,a')
        op('move', 'a1,x0')
    op('mpyi', '%s,x0,a' % imm(64.0 / 127.0))
    op('asl', 'a', comment='v/127')


def kt(src, field='p1'):
    """x0 = (v - 64)/63 limited to [-1, 1), a = the same."""
    op('move', '%s,a' % src)
    if field == 'lo':
        op('asl', '#$8,a,a')
    op('bsr', 'ev_ktp' if field == 'p1' else 'ev_kth')


def ex2(sq):
    """a = v in [-1.125, 0] -> a = (2^v)^(2^sq), sq 2 or 3. Clobbers x0, y0."""
    assert sq in (2, 3), sq
    op('bsr', 'ev_exq')
    if sq == 3:
        op('move', 'a,x0')
        op('mpy', 'x0,x0,a')


def sinq():
    """a = m in [0,1] -> a = sin(pi m/2). Clobbers x0, x1, y0."""
    op('bsr', 'ev_sin')


lab('proc')
op('move', 'a1,y0', comment="the dispatcher's flag: nonzero for a block's main call, 0 for a split sub-call")
L_('; Bounded clearing, 128 words per call: dry until the ring is clean.')
op('move', '%s,a' % m('clr'))
op('tst', 'a')
op('beq', 'ev_ready')
op('sub', '#$1,a')
op('move', 'a,%s' % m('clr'))
op('cmp', '#>%s,a' % hx(CLR_CALLS))
op('bge', 'ev_clrx', comment='a dry call that clears nothing')
op('asl', '#$7,a,a')
op('move', '%s,x0' % m('base'))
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
op('move', '#>$ffffff,m1')
op('move', '#>$ffffff,m2')
op('move', '%s,y1' % m('frac'))
op('clr', 'a')
op('move', 'a,%s' % m('frac'))
op('move', '#>$2,n2')
for first, count in (('v_dgm1', 12),):
    if addr(first) < 0x40:
        op(*LUA(first, 'r1').split(None, 1))
        op(*LUA(first, 'r2').split(None, 1))
    else:
        op('move', 'r7,r1')
        op('move', '#>$%x,n1' % addr(first))
        op('lua', '(r1+n1),r1')
        op('move', 'r1,r2')
    op('do', '#%d,>ev_fold' % (count // 2))
    op('move', 'x:(r1)+,a')
    op('move', 'x:(r1)+,x0')
    op('mac', 'x0,y1,a', 'x:(r1)+,b')
    op('move', 'x:(r1)+,x0')
    op('mac', 'x0,y1,b', 'a,x:(r2)+n2')
    op('nop')
    op('move', 'b,x:(r2)+n2')
    lab('ev_fold')
L_('; SIZE glides every delay, so its own glide is second order: u follows the target')
L_('; and the slope follows u, both on every call. A slope that changed only every fourth')
L_('; block would step the pitch of every line there (a block-rate zipper while SIZE moves).')
op('move', '%s,a' % m('u_S'))
op('move', '%s,b' % m('t_S'))
op('sub', 'a,b')
op('asr', '#$3,b,b')
op('add', 'b,a', comment='u += (t - u)/8')
op('move', 'a,%s' % m('u_S'))
op('tfr', 'a,b')
op('move', '%s,a' % m('v_S'))
op('sub', 'a,b')
op('asr', '#$3,b,b')
op('move', 'b,%s' % m('d_S'), comment='slope (u - v)/8')
op('tfr', 'y0,a')
op('tst', 'a')
op('beq', 'ev_loop', comment='a split sub-call continues the ramps')
op('move', '%s,a' % m('grp'))
op('add', '#$1,a')
op('and', '#>$000003,a')
op('move', 'a1,%s' % m('grp'))
op('move', 'a1,x0')
op('tfr', 'x0,a')
op('tst', 'a')
op('beq', 'ev_gr0')
op('cmp', '#$1,a')
op('beq', 'ev_gr1')
op('cmp', '#$2,a')
op('beq', 'ev_gr2')
op('bra', 'ev_gr3')

# ---- group 0: SIZE, DCY (each with its envelope amount) ------------------------------
lab('ev_gr0')
L_('; envelope amounts: EDCY (slot 9), ESIZ (slot 10); envn = min(1, 4 env)')
op('move', '%s,a' % m('env'))
op('asl', '#$2,a,a')
op('move', 'a,y1', comment='envn, limited')
kt('x:(r6+$e)', 'hi')
op('mpy', 'x0,y1,b', comment='ESIZ env')
op('move', 'b,%s' % m('tt'))
kt('x:(r6+$d)', 'lo')
op('mpy', 'x0,y1,b', comment='EDCY env')
op('move', 'b,%s' % m('tm'))
L_('; SIZE (slot 0): u + ESIZ env in [0,1] -> S = 2^(-6(1-u)), six octaves')
ku(K_(0))
op('move', '%s,x0' % m('tt'))
op('add', 'x0,a')
op('tst', 'a')
op('bge', 'ev_szlo')
op('clr', 'a')
lab('ev_szlo')
op('move', 'a,x0', comment='u, limited at 1')
op('move', 'x0,%s' % m('us'))
op('mpyi', '%s,x0,a' % imm(0.75))
op('sub', '%s,a' % imm(0.75), comment='v = 0.75u - 0.75')
ex2(3)
op('tfr', 'a,b')
op('move', 'b,%s' % m('t_S'), comment='the target; every call glides toward it')
L_('; DCY (slot 1): u + EDCY env; g = 1 - (1 - 1.2u)^2 to 100% at u = 5/6, then 1.2u')
L_('; to 120%; G = 2g/3 drives the saturator')
ku(K_(1))
L_('; EDCY may lengthen the decay up to u = 0.75 (DCY 95, g = 0.99) but never into the')
L_('; sustain zone: only DCY itself goes there. u = min(u + EDCY env, max(u, 0.75))')
op('tfr', 'a,b')
op('move', '%s,x0' % imm(0.75))
op('cmp', 'x0,b')
op('tlt', 'x0,b', comment='max(u, 0.75)')
op('move', 'b,y1')
op('move', '%s,x0' % m('tm'))
op('add', 'x0,a', comment='u + EDCY env')
op('cmp', 'y1,a')
op('tge', 'y1,a')
op('tst', 'a')
op('bge', 'ev_dclo')
op('clr', 'a')
lab('ev_dclo')
op('move', 'a,x0', comment='u, limited at 1')
op('mpyi', '%s,x0,b' % imm(0.8), comment='G = 0.8u, the sustain zone')
op('mpyi', '%s,x0,a' % imm(0.6))
op('asl', 'a', comment='1.2u')
op('cmp', '%s,a' % imm(ONE))
op('bge', 'ev_dcsz')
op('neg', 'a')
op('add', '%s,a' % imm(ONE))
op('move', 'a,x0')
op('mpy', 'x0,x0,a')
op('neg', 'a')
op('add', '%s,a' % imm(ONE), comment='g')
op('move', 'a,x0')
op('mpyi', '%s,x0,b' % imm(2.0 / 3.0))
lab('ev_dcsz')
upd('G')
op('bra', 'ev_loop')

# ---- group 1: ABSB, DPTH, SPD ----------------------------------------------------------
lab('ev_gr1')
L_('; ABSB (slot 2): diffusion 0..0.8 up to 0.3, then damping d = (u-0.3)/0.7,')
L_('; absorb clp = 0.07 + 0.93 (1-d)^2')
ku(K_(2))
op('move', 'a,%s' % m('tt'))
op('move', 'a,x0')
op('mpyi', '%s,x0,b' % imm(0.8 / 0.3 / 4.0))
op('asl', '#$2,b,b')
op('move', '%s,y1' % imm(0.8))
op('cmp', 'y1,b')
op('tge', 'y1,b')
upd('gap')
op('move', '%s,a' % m('tt'))
op('sub', '%s,a' % imm(0.3))
op('tst', 'a')
op('bge', 'ev_dmlo')
op('clr', 'a')
lab('ev_dmlo')
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(1.0 / 0.7 / 2.0))
op('asl', 'a', comment='d')
op('neg', 'a')
op('add', '%s,a' % imm(ONE))
op('move', 'a,x0')
op('mpy', 'x0,x0,a', comment='(1-d)^2')
op('move', 'a,x0')
op('mpyi', '%s,x0,b' % imm(1 - CLP_MIN))
op('add', '%s,b' % imm(CLP_MIN))
upd('clp')
L_('; DPTH (slot 3), t: below 0 cyclic c = 0.9 t^2; to 0.75 ergodic e = 0.9 (t/0.75)^2;')
L_('; above, shimmer s = (t-0.75)/0.25 of the grains glide up an octave, e = 0.9 (1-s)')
kt(K_(3))
op('move', 'a,%s' % m('tt'))
op('clr', 'b')
op('tst', 'a')
op('bge', 'ev_cyc0')
op('mpyi', '%s,x0,a' % imm(0.45))
op('move', 'a,y0')
op('mpy', 'y0,x0,b', comment='c/2 = 0.45 t^2')
lab('ev_cyc0')
upd('c2', snap=True)
op('move', '%s,a' % m('tt'))
op('clr', 'b')
op('move', 'b,%s' % m('sigt'))
op('tst', 'a')
op('ble', 'ev_erg0')
op('cmp', '%s,a' % imm(0.75))
op('bgt', 'ev_shim')
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(1.0 / 0.75 / 2.0))
op('asl', 'a')
op('move', 'a,x0', comment='t/0.75')
op('mpy', 'x0,x0,a')
op('move', 'a,x0')
op('mpyi', '%s,x0,b' % imm(0.9), comment='e')
op('bra', 'ev_erg0')
lab('ev_shim')
op('sub', '%s,a' % imm(0.75))
op('asl', '#$2,a,a')
op('move', 'a,x0', comment='s, limited at 1')
L_('; no new gliding grains until the cyclic depth has glided to exactly 0: a glide')
L_('; under a large cyclic offset would read ahead of its line')
op('move', '%s,b' % m('v_c2'))
op('tst', 'b')
op('bne', 'ev_sblk')
op('move', 'x0,%s' % m('sigt'))
lab('ev_sblk')
op('move', '%s,b' % imm(0.9))
op('mpyi', '%s,x0,a' % imm(0.9))
op('sub', 'a,b', comment='e = 0.9 (1 - s)')
lab('ev_erg0')
upd('e', snap=True)
L_('; SPD (slot 4): f = 0.5 Hz 2^(9u): cyclic rotation and grain phase step; in the')
L_('; shimmer zone the grain lasts 0.75 L2 S ticks instead (SIZE sets it)')
ku(K_(4))
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(1.125 / 2))
op('asl', 'a')
op('sub', '%s,a' % imm(1.125), comment='v = (9u-9)/8')
ex2(3)
op('move', 'a,x0', comment='f/256 Hz')
op('mpyi', '%s,x0,a' % imm(2 * math.pi * 256 / FT))
op('move', 'a,%s' % m('kosc'))
op('mpyi', '#>%d,x0,a' % round((1 << 24) * 256 / FT))
op('move', 'a1,%s' % m('dp'))
op('move', '%s,a' % m('sigt'))
op('tst', 'a')
op('beq', 'ev_loop')
op('move', '%s,x0' % m('us'))
op('mpyi', '%s,x0,a' % imm(-0.75))
ex2(3)
op('move', 'a,x0', comment='2^(-6u)')
op('mpyi', '#>%d,x0,a' % round((1 << 24) * 64 / (0.75 * L[2])))
op('move', 'a1,%s' % m('dp'))
op('bra', 'ev_loop')

# ---- group 2: PRE, the reverse rate, REV --------------------------------------------------
lab('ev_gr2')
L_('; PRE (slot 7): D = 154 * 2^(%.2fu) samples (7..250 ms), as a fraction of %d, at most %d (%d ms, from PRE %d)'
   % (PRE_OCT, PRE, D_MAX, D_MAX / FT * 1000, math.ceil(127 * math.log2(D_MAX / 154.0) / PRE_OCT)))
ku('x:(r6+$c)', 'lo')
op('move', 'a,%s' % m('tt'))
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(PRE_OCT / 8))
op('sub', '%s,a' % imm(PRE_OCT / 8))
ex2(3)
op('move', '%s,x0' % imm(D_MAX / PRE))
op('cmp', 'x0,a')
op('tgt', 'x0,a', comment='D <= %d' % D_MAX)
op('tfr', 'a,b')
upd('prel')
L_('; reverse heads advance 2/W of the window per tick: drho = 2^25/154 * 2^(-%.2f max(u, u42))' % PRE_OCT)
op('move', '%s,a' % m('tt'))
op('move', '%s,x0' % imm(U_WMIN))
op('cmp', 'x0,a')
op('tlt', 'x0,a')
op('move', '%s,x0' % imm(U_DMAX))
op('cmp', 'x0,a')
op('tgt', 'x0,a')
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(-PRE_OCT / 8))
ex2(3)
op('move', 'a,x0')
op('mpyi', '#>%d,x0,a' % round((1 << 25) / 154.0))
op('move', 'a1,%s' % m('drho'))
L_('; REV (slot 8): a change ducks the pre-delay output, switches at silence, reopens')
op('move', 'x:(r6+$d),a')
op('and', '#>$ff0000,a')
op('move', 'a1,x0')
op('tfr', 'x0,a')
op('tst', 'a')
op('move', '#>$1,x0')
op('tne', 'x0,a', comment='requested mode')
op('move', '%s,x0' % m('rmode'))
op('cmp', 'x0,a')
op('beq', 'ev_rvok')
op('move', 'a,x1')
op('move', '%s,b' % m('v_dk'))
op('cmp', '#>$002000,b')
op('bge', 'ev_rvdk')
op('move', 'x1,%s' % m('rmode'), comment='closed: switch')
op('clr', 'a')
op('move', 'a,%s' % m('rho'))
lab('ev_rvdk')
op('clr', 'b')
op('bra', 'ev_rvup')
lab('ev_rvok')
op('move', '%s,b' % imm(ONE))
lab('ev_rvup')
upd('dk')
op('bra', 'ev_loop')

# ---- group 3: MIX, TILT, the wet-off cleanup ------------------------------------------------
lab('ev_gr3')
L_('; MIX (slot 5): equal power, wg = sin(pi m/2), dg = cos(pi m/2); 0 is the exact dry')
ku(K_(5))
op('move', 'a,%s' % m('tm'))
op('tst', 'a')
op('beq', 'ev_mxz', comment='MIX 0: no wet gains or tilt to work out')
sinq()
op('move', 'a,x0', comment='wet gain, limited at 1')
op('move', 'x0,%s' % m('tc'))
op('move', '%s,b' % m('tm'))
op('move', '%s,a' % imm(ONE))
op('sub', 'b,a', comment='1 - m')
sinq()
op('sub', '%s,a' % imm(ONE), comment='dg - 1')
op('tfr', 'a,b')
upd('dgm1', snap=True)
L_('; TILT (slot 6, SETUP A), t: lows below 250 Hz 2^(-2t) (+-12 dB), highs above 2 kHz 2^(4t)')
L_('; (-+24 dB), mids untouched: t0 = k wg, t1 = t0 (gL - 1), t2 = t0 (gH - 1), k = 3.5/64')
kt('x:(r6+$c)', 'hi')
op('move', 'a,%s' % m('tt'))
op('sub', '%s,a' % imm(ONE))
op('asr', 'a')
ex2(3)
op('move', 'a,%s' % m('tm'), comment='gH/16')
op('move', '%s,a' % m('tt'))
op('add', '%s,a' % imm(ONE))
op('asr', 'a')
op('neg', 'a')
ex2(2)
op('move', 'a,%s' % m('tt'), comment='gL/4')
op('move', '%s,x0' % m('tc'))
op('mpyi', '%s,x0,b' % imm(tilt_scale()), comment='t0 = k wg')
op('move', 'b,%s' % m('tc'))
upd('t0', snap=True)
op('move', '%s,a' % m('tt'))
op('sub', '%s,a' % imm(0.25), comment='(gL - 1)/4')
op('move', 'a,x0')
op('move', '%s,y0' % m('tc'))
op('mpy', 'y0,x0,b')
op('asl', '#$2,b,b')
upd('t1', snap=True)
op('move', '%s,a' % m('tm'))
op('sub', '%s,a' % imm(1.0 / 16), comment='(gH - 1)/16')
op('move', 'a,x0')
op('move', '%s,y0' % m('tc'))
op('mpy', 'y0,x0,b')
op('asl', '#$4,b,b')
upd('t2', snap=True)
op('bra', 'ev_mxc')
lab('ev_mxz')
L_('; MIX 0: the dry gain glides to exactly 1 and every wet gain to 0 (the same targets the')
L_('; full path computes there, for less: MIX 0 must not be the dearest setting)')
op('clr', 'b')
upd('dgm1', snap=True)
for p_ in ('t0', 't1', 't2'):
    op('clr', 'b')
    upd(p_, snap=True)
lab('ev_mxc')
L_('; the wet fully off and settled: clear the interpolators, so MIX 0 is bit-exact dry')
op('move', 'r7,r1')
op('move', '#$%x,n1' % addr('v_t0'))
op('clr', 'a')
op('lua', '(r1+n1),r1')
op('do', '#6,>ev_mya')
op('move', 'x:(r1)+,b')
op('abs', 'b')
op('add', 'b,a')
lab('ev_mya')
op('tst', 'a')
op('bne', 'ev_loop')
op('lua', '(r7+$%x),r2' % addr('jL0'))
op('move', 'r7,r1')
op('move', '#$%x,n1' % addr('tlL'))
op('clr', 'a')
op('lua', '(r1+n1),r1')
op('do', '#6,>ev_myc')
op('move', 'a,x:(r2)+')
lab('ev_myc')
op('do', '#12,>ev_myi')
op('move', 'a,x:(r1)+')
lab('ev_myi')
# ---- the frame loop ----------------------------------------------------------------
# One loop pass is a frame pair: arm A reads the tank, arm B writes it. r1 reads and r2 writes the state in
# the order of LAYOUT, r3 reads the ramps, r4 the delay heads; the free slot after each arithmetic result
# holds work of the next step, so the pipeline has nothing to wait for.
K0, K2 = 0.75 * L[2] / L[0], 0.75


def D(name):
    return 'x:(r7+$%x)' % addr(name) if addr(name) else 'x:(r7)'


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
        op(t[0], t[1] if len(t) > 1 else '', par.strip(), com.strip())


lab('ev_loop')
B_(f'''
move n7,{D('left')} ; kept: n7 is the arm-A-alone flag below
move n7,a
asl #$12,a,a ; frames / 32: where this call's ramps end
move a1,{D('frac')}
move {D('head')},r5
move #>{hx(RING - 1)},x0
move x0,m5
move x0,m4
move x0,m3
move #>$ffffff,x0
move x0,m1
move x0,m2
move x0,m6
move #>$040000,n6
move n6,r6 ; the ramp position: +1/32 a frame
move #$4,n2
lua (r7+{'$%x' % addr('v_dgm1')}),r3
move r7,r1
move r7,r2
move {D('ph')},a
tst a
beq ev_even
; an odd split left arm B to run: point the streams at it and run it alone
move r3,r1
move #$17,n1
move #$c,n3
move {D('Ssv')},n4
move {D('jL1')},y1
move {D('jR1')},y0
move (r3)+n3 ; -> v_dk
bsr ev_armb
move {D('left')},a
sub #$1,a
bra ev_pairs
ev_even:
move {D('iL2')},y1 ; last tick's path 0: this frame's wet
move {D('iR2')},y0
move {D('left')},a
ev_pairs:
move a1,x0
asr a
move a1,n0
move n0,a
tst a
move x0,x1
beq ev_nopr
move x1,{D('left')}
move #$0,n7
bsr ev_run
move {D('left')},x1
ev_nopr:
btst #0,x1
bcc ev_done
move #$1,n7 ; an odd frame left: arm A alone
bsr ev_arma
move n4,{D('Ssv')}
move #>$1,a
bra ev_save
ev_done:
clr a
ev_save:
move a,{D('ph')}
move r5,{D('head')}
''')
INLOOP[0] = False
# the caller's n7 back: frac holds it at bits 18 and up
B_(f'''
move {D('frac')},a
lsr #$12,a
move a1,n7
move #>$ffffff,x0
move x0,m3
move x0,m4
move x0,m5
rts
ev_run:
do n0,>ev_end
ev_arma:
; ==== A: out = dry (1 + dgm1) + wet of the last tick; decimator path 0 ====
move x:(r3)+,b ; v_dgm1
move x:(r3)+,x0
move r6,x1
mac x1,x0,b | x:(r0)+,x0 ; dgm1 ; L
tfr x0,a
move b,x1
mac x1,x0,a | x:(r0)-,b ; R
add y1,a
add x0,b ; L + R
move a,x:(r0)+
asr b | x:(r0),x0 ; x ; R
tfr x0,a
mac x1,x0,a | x:(r1)+,x0 ; x[n-1]
add y0,a | b,x:(r2)+
move x:(r1)+,x1 ; out[n-1]
move a,x:(r0)+
sub x1,b | x0,a
move #>{fq(HD[0])},y0
move b,x0
mac y0,x0,a | x:(r3)+,b ; path 0 ; v_S
move r6,y1 ; ramp position
move a,x:(r2)+
move x:(r3)+,x0
mac x0,y1,b | x:(r1)+,x0 ; S ; gp
move x:(r1)+,y0 ; dp
move b,x1 ; S
tfr y0,b | x:(r1)+,n1 ; jx
move {D('dw1')},y0 ; path 1 of the odd frame
add x0,b ; gp'
add y0,a
asr a
move b1,y0
eor x0,b | y0,x:(r2)+ ; a new quarter? ; gp'
move a,y:(r5) ; d: the pre-delay write
and #>$c00000,b
beq ev_nlat
; a new quarter: line j keeps its old head and latches a random position (a gliding grain on 0 and 2)
move x1,n0
tfr y0,b
lsr #$16,b
move b1,x0
move x0,{D('jy')} ; j
asl #$2,b,b
move b1,n4
lua (r7+{'$%x' % addr('rn0')}),r4
add #>{hx(X['ct0'] - X['kold'])},b
move b1,n1
move b1,{D('jx')}
move (r4)+n4
; xorshift 5/9/11 (full period on 24 bits)
move {D('rng')},a
move a1,x0
asl #$5,a,a
eor x0,a
move a1,x0
lsr #$9,a
eor x0,a
move a1,x0
asl #$b,a,a
eor x0,a
move a1,{D('rng')}
move a1,x1 ; r
move {D('jy')},x0
btst #0,x0 ; odd lines never glide
bcs ev_lstt
and #>$000fff,a
asl #$b,a,a
move a1,x0
tfr x0,a
move {D('sigt')},x0
cmp x0,a
blt ev_shfl
ev_lstt:
tfr x1,a
lsr a
and #>$fffffe,a ; a static grain: uniform position, flag clear
clr b
bra ev_lpos
ev_shfl:
move #>{fq(K0)},b ; a gliding grain: position 0, flag bit set, its glide factor
move {D('jy')},x0
btst #1,x0
bcc ev_lk0
move #>{fq(K2)},b
ev_lk0:
move #>$1,a
ev_lpos:
move a1,x0
move x:(r4),a
move a,{D('rold')}
move x0,x:(r4)+
move x:(r4)+,a
move a,{D('llo')}
move x:(r4)+,a
move a,{D('lwo')}
move {D('jy')},x0
clr a
btst #0,x0
bcs ev_lodd
btst #1,x0
bcs ev_lln2
move {D('kn0')},a
move b,{D('kn0')}
bra ev_lodd
ev_lln2:
move {D('kn2')},a
move b,{D('kn2')}
ev_lodd:
move a,{D('kold')}
move n0,x1
ev_nlat:
; ramps c/2 and e; tau = frac(4 gp); 1 - w with w = 3 tau^2 - 2 tau^3; tau/4
move x:(r3)+,a
move x:(r3)+,x0
mac x0,y1,a | x:(r3)+,b
move x:(r3)+,x0
mac x0,y1,b | a,y1 ; e ; c/2
tfr y0,a
asl #$2,a,a
lsr a | b,n0 ; tau ; e
move x1,n4 ; S, for arm B too
move a1,x0
mpy x0,x0,a | (r2)+
tfr x0,b
asr #$2,b,b
move a,x1
mpy x1,x0,b | b,r4 ; tau^3 ; tau/4
sub b,a | (r2)+
asl a | (r2)+
add x1,a | x:(r1)+,x0 ; w ; k
move #>{fq(ONE)},b
sub a,b | x:(r1)+,a ; 1 - w ; sx
move x:(r1)+,x1 ; cy
move b,n3
; cyclic quadrature rotation
mac -x1,x0,a | x1,b ; sx -= k cy
nop
move a,x1
mac x1,x0,b | a,x:(r2)+ ; cy += k sx
mpy y1,x1,a ; c/2 sx
move b,x1
mpy y1,x1,b | b,x:(r2)+ ; c/2 cy
move a,x0
; ct_i = c/2 (1 +- s): lines take +sx, +cy, -sx, -cy
tfr y1,a | b,x1
add x0,a | (r2)+
tfr y1,b | (r2)+
add x1,b | a,x:(r2)+n2
tfr y1,a
sub x0,a | b,x:(r2)+n2
tfr y1,b | x:(r1)+,x0 ; kn0
sub x1,b | a,x:(r2)+n2
move n4,x1 ; S
move b,x:(r2)+n2
; the glides of lines 0 and 2: kn S phase, kn = 0 unless the grain glides
mpy x1,x0,a | x:(r1)+,x0 ; kn0 S ; kn2
tfr y0,b
lsr b | a,y1 ; phase 0
mpy x1,x0,a ; kn2 S
move b1,y0
move #$40,x0
eor x0,b ; phase 2, half a turn on
mpy y1,y0,a | a,y1 ; g0
move b1,y0
mpy y1,y0,b ; g2
move a,n5
move n0,y1 ; e
move b,n0
; heads: m = ct + e r ; u = S - S m (- glide) ; offset = W - u L. A gliding line keeps u >= 2^-11
move x:(r1)+,a ; line 0
move x:(r1)+,x0
mac x0,y1,a | x:(r1)+,y0
tfr x1,b | (r2)+n2
move a,x0
mac -x1,x0,b | n5,x0
sub x0,b | x:(r1)+,a
move #>$001000,x0
cmp x0,b
tlt x0,b
nop
move b,x0
mac y0,x0,a | x:(r1)+,b
move x:(r1)+,x0 ; line 1
mac x0,y1,b | a1,x:(r2)+
move a0,x:(r2)+
tfr x1,a | b,x0
mac -x1,x0,a | x:(r1)+,y0
move x:(r1)+,b
move a,x0
mac y0,x0,b | x:(r1)+,a
move x:(r1)+,x0 ; line 2
mac x0,y1,a | b1,x:(r2)+
move b0,x:(r2)+
tfr x1,b | a,x0
mac -x1,x0,b | n0,x0
sub x0,b | x:(r1)+,y0
move #>$001000,x0
cmp x0,b | x:(r1)+,a
tlt x0,b
nop
move b,x0
mac y0,x0,a | x:(r1)+,b
move x:(r1)+,x0 ; line 3
mac x0,y1,b | a1,x:(r2)+
move a0,x:(r2)+
tfr x1,a | b,x0
mac -x1,x0,a | x:(r1)+,y0
move x:(r1)+,b
move a,x0
mac y0,x0,b | x:(r1)+,x0 ; rold
; the line in its quarter keeps its old head too: a fifth one
move x:(r1+n1),a ; ct_j
mac x0,y1,a | b1,x:(r2)+
move b0,x:(r2)+
tfr x1,b | a,x0
mac -x1,x0,b | x:(r1)+,y0
mpy x1,y0,a | r4,y1 ; K = kold S ; tau/4
sub a,b | x:(r1)+,y0
move a,x0
mac -x0,y1,b | x:(r1)+,a ; - K tau/4: the old grain glides on
move #>$001000,x0
cmp x0,b | x:(r1)+,n5
tlt x0,b
nop
move b,x0
mac y0,x0,a
clr b
lua (r5+n5),r4
move a1,x:(r2)+
; read the five heads: psi in x0, s0 in y1, s1 in y0; b2 and b0 stay 0
move x:(r1)+,b1
lsr b | x:(r1)+,n5
move y:(r4)+,y1
move b,x0 | y:(r4),y0
move a0,x:(r2)+
''')
B_(f'''
move (r2)+
do #4,>ev_hdz
lua (r5+n5),r4
mpy y0,x0,a | x:(r1)+,b1
mac -x0,y1,a
lsr b | x:(r1)+,n5
add y1,a | y:(r4)+,y1
move b,x0 | y:(r4),y0
move a,x:(r2)+
ev_hdz:
''')
B_(f'''
mpy y0,x0,a | n5,n1 ; the old head, crossfaded out by 1 - w ; j
mac -x0,y1,a | n3,x1
add y1,a
move x:(r1+n1),b
sub b,a
move r6,y1
move a,x0
mac x1,x0,b | x:(r3)+,a
move x:(r3)+,x0
move b,x:(r1+n1)
move r2,r4
mac x0,y1,a | x:(r3)+,b ; clp
move x:(r3)+,x0
mac x0,y1,b | a,y0 ; G ; clp
; absorb lp += clp (x - lp); lines 0 and 1 then block DC (exact zero, no dead band)
move x:(r4)+,x0
tfr x0,a | x:(r1)+,x1
mac -x0,y0,a | b,y1
''' .replace('mac -x0,y0,a | b,y1', 'mac -y0,x0,a | b,y1') + f'''
mac x1,y0,a | x:(r1)+,x1
mpy x1,y0,b | x:(r4)+,x1
sub x0,a | a,x:(r2)+
mac -x1,y0,b | x:(r4)+,a0
add x1,b | x:(r4)+,x0
nop
sub x1,b | b,x:(r2)+
move x0,b0
move x:(r4)+,x0
move x:(r4)+,x1
maci #>{fq(RDC)},x0,a
maci #>{fq(RDC)},x1,b
move a0,x:(r2)+
move b0,x:(r2)+
move a,x:(r2)+
move b,x:(r2)+
move x:(r4)+,x0
tfr x0,a | x:(r1)+,x1
mac -y0,x0,a | x:(r4)+,x0
mac x1,y0,a | x:(r1)+,x1
tfr x0,b
mac -y0,x0,b | a,x:(r2)+
; h = 16 G x, s/2 = (0.375 h - 0.125 h^3)/2, lines 2 and 3 side by side, then 0 and 1; butterflies between
mac x1,y0,b | a,x0
mpy x0,y1,a | (r1)+
move b,x:(r2)+
move b,x1
mpy y1,x1,b | (r1)+
asl #$4,a,a
asl #$4,b,b
move a,x0
move b,y0
mpy x0,x0,a | y1,n5
mpy y0,y0,b | (r1)+
move a,x1
mpy x1,x0,a | b,y1
mpy y1,y0,b | (r1)+
move a,x1
mpyi #>{fq(HALF_SAT[0])},x0,a
move b,y1
mpyi #>{fq(HALF_SAT[0])},y0,b
maci #>{fq(-HALF_SAT[1])},x1,a
maci #>{fq(-HALF_SAT[1])},y1,b
move a,x0
move b,x1
tfr x0,a | n5,y1
add x1,a
tfr x0,b | x:(r1)+,x0
sub x1,b | a,x:(r2)+
mpy x0,y1,a | x:(r1)+,x1
move b,x:(r2)+
mpy y1,x1,b | (r1)+
asl #$4,a,a
asl #$4,b,b
move a,x0
move b,y0
mpy x0,x0,a | (r2)-
mpy y0,y0,b | (r2)-
move a,x1
mpy x1,x0,a | b,y1
mpy y1,y0,b | (r1)+
move a,x1
mpyi #>{fq(HALF_SAT[0])},x0,a
move b,y1
mpyi #>{fq(HALF_SAT[0])},y0,b
maci #>{fq(-HALF_SAT[1])},x1,a
maci #>{fq(-HALF_SAT[1])},y1,b
move a,x0
move b,x1
tfr x0,a | x:(r1)+,y0
add x1,a | x:(r1)+,y1
tfr x0,b | (r1)+
sub x1,b | a,x0
add y0,a | (r1)+
move b,x1
add y1,b | a,x:(r2)+
tfr x0,a
sub y0,a | b,x:(r2)+
tfr x1,b | (r6)+n6
sub y1,b | a,x:(r2)+
; interpolator path 1 (c1) on last tick's wet: the odd frame's output, carried in y1 and y0
move x:(r1)+,x0 ; x[n-1]
move b,x:(r2)+
move x:(r1)+,x1
tfr x1,a | x:(r1)+,y1
sub y1,a | x1,x:(r2)+
tfr x0,b
move #>{fq(HB[1])},y0
move a,x0
mac y0,x0,b | (r2)+
move x:(r1)+,x0
move b,x:(r2)+
tfr x0,b | b,y1
move x:(r1)+,x1
tfr x1,a | x:(r1)+,x0
sub x0,a | x1,x:(r2)+
move #$17,n1
move a,x0
mac y0,x0,b | (r2)+
move n7,a
move b,y0
tst a | b,x:(r2)+
bne ev_tail
ev_armb:
; ==== B: out, decimator path 1 ====
move x:(r1)+,b ; v_dgm1
move x:(r1)+n1,x0
move r6,x1
mac x1,x0,b | x:(r0)+,x0
tfr x0,a | r1,r2
move b,x1
mac x1,x0,a | x:(r0)-,b
add y1,a
add x0,b
move a,x:(r0)+
asr b | x:(r0),x0
tfr x0,a
mac x1,x0,a | x:(r1)+,x0
add y0,a | b,x:(r2)+
move x:(r1)+,x1
move a,x:(r0)+
sub x1,b | x0,a
move #>{fq(HD[1])},y0
move b,x0
mac y0,x0,a | x:(r3)+,b ; path 1 ; v_dk
move r6,y1
move a,x:(r2)+
move x:(r3)+,x0
mac x0,y1,b | x:(r3)+,a ; duck
move x:(r3)+,x0
mac x0,y1,a | x:(r1)+,x0 ; pre-delay ; mode
tfr x0,b | b,n0
tst b
bne ev_rvrs
; forward: D/{PRE}
move a,x0
mpyi #>{fq(-PRE / 8388608.0) if False else hx(-PRE)},x0,a
clr b | (r1)+
move a1,n5
move a0,b1
lsr b | (r1)+
move b,x0
lua (r5+n5),r4
clr a | (r2)+
clr a | (r2)+
clr a | (r2)+
move y:(r4)+,y1
move y:(r4),y0
mpy y0,x0,a
mac -x0,y1,a
add y1,a | n0,y1
nop
move a,x0 ; q ; duck
bra ev_pred
ev_rvrs:
; reverse: two heads sweep back through W = max(D, 42 ms), smoothstep crossfade.
; head offset = -(2 + phase (W-4)), the phase a 24-bit wrap stepped 2/W per tick
move #>{fq(W_MIN / PRE)},x0
cmp x0,a | (r2)+
tlt x0,a
sub #>{fq(4.0 / PRE)},a
move x:(r1)+,x1 ; rho
move a,x0
mpyi #>{hx(-PRE)},x0,a ; -(W - 4), whole samples
move x:(r1)+,b
add x1,b | a1,y1
nop
move b1,x1
tfr x1,a | x1,x:(r2)+
abs a | x1,b ; triangle
lsr b
move a,x0
mpy x0,x0,a | b1,x1 ; head A phase
mpy y1,x1,b | (r2)+
move a,y0
sub #$2,b
mac -y0,x0,a
asl a | b1,n5
add y0,a | b0,x0 ; head A weight ; its fraction
tfr x1,b
move a,n1
move #$40,y0
eor y0,b
lua (r5+n5),r4
move b1,x1 ; head B phase
mpy y1,x1,b
tfr x0,a
sub #$2,b
lsr a | y:(r4)+,y1
move b1,n5
move a1,x0
move y:(r4),y0
mpy y0,x0,a | b0,x1
mac -x0,y1,a
lua (r5+n5),r4
add y1,a
tfr x1,b
lsr b | a,x1
move y:(r4)+,y1
move b1,x0
move y:(r4),y0
mpy y0,x0,b
mac -x0,y1,b
add y1,b | n1,y0
tfr x1,a
sub b,a
move n0,y1 ; duck
move a,x0
mac y0,x0,b ; q = B + wA (A - B)
nop
move b,x0
ev_pred:
; duck (REV switching), input DC block, qi = q/8 (the allpass inputs are quartered)
mpy x0,y1,a | x:(r1)+,x0
move x:(r1)+,y0
sub x0,a | a,x:(r2)+
move y0,a0
move x:(r1)+,x0
maci #>{fq(RDCIN)},x0,a
move n4,x1 ; S
move a0,x:(r2)+
move a,x0
move a,x:(r2)+
mpyi #>{fq(INJ / 4)},x0,b ; qi
; the four allpass heads at a_i S below their writes
lua (r7+{'$%x' % addr('po0')}),r1
move b,n1
move r1,r2
move #>{fq(-A[0] / 8388608.0)},y0
mpy x1,y0,a
move #>{fq(-A[1] / 8388608.0)},y0
add #>{hx(seg['ap0'])},a
mpy x1,y0,b
move #>{fq(-A[2] / 8388608.0)},y0
add #>{hx(seg['ap1'])},b
move a1,x:(r2)+
move a0,x:(r2)+
mpy x1,y0,a | b1,x:(r2)+
move b0,x:(r2)+
add #>{hx(seg['ap2'])},a
move #>{fq(-A[3] / 8388608.0)},y0
mpy x1,y0,b | a1,x:(r2)+
move a0,x:(r2)+
add #>{hx(seg['ap3'])},b
move r6,y1
move b1,x:(r2)+
move b0,x:(r2)+
; ramps: diffusion g in x1, tilt gains t0 n0, t1 n2, t2 n4
move x:(r3)+,a
move x:(r3)+,x0
mac x0,y1,a | x:(r3)+,b
move x:(r3)+,x0
mac x0,y1,b | a,x1
move x:(r3)+,a
move x:(r3)+,x0
mac x0,y1,a | b,n0
move x:(r3)+,b
move x:(r3)+,x0
mac x0,y1,b | a,n2
lua (r7+{'$%x' % addr('f0')}),r2
move b,n4
; allpass i: W' = v/4 + g Wd ; y/4 = Wd - g W' into the line. r3 walks the eight write heads
move #>{hx(seg['ap0'])},n3
move r5,r3
clr b | x:(r1)+,n5
move x:(r1)+,b1
lsr b
move (r3)+n3
lua (r5+n5),r4
move #>{hx(seg['ln0'] - seg['ap0'])},n3
move x:(r1)+,n5
''')
for i in range(4):
    B_(f'''
; line {i}
move y:(r4)+,y1
move b,x0 | y:(r4),y0
mpy y0,x0,a | x:(r2),b
mac -x0,y1,a | n1,x0
add y1,a
add x0,b
move a,y0
mac x1,y0,b
tfr y0,a
move b,y1
mac -y1,x1,a | b,y:(r3)+n3
''')
    if i < 3:
        B_(f'''
move #>{hx(seg['ap%d' % (i + 1)] - seg['ln%d' % i])},n3
lua (r5+n5),r4
clr b | a,x:(r2)+
move a,y:(r3)+n3
move x:(r1)+,b1
move #>{hx(seg['ln%d' % (i + 1)] - seg['ap%d' % (i + 1)])},n3
lsr b {'| x:(r1)+,n5' if i < 2 else ''}
''')
B_(f'''
move #$39,n1
move a,x1
move a,y:(r3)
; wet = taps + 0.5 (allpass outputs): L takes y0 - y3, R y1 - y2; x0 - x2 and x1 - x3
move (r2)-
move x:(r2)-,x0
move x:(r2)-,b
sub x0,b | x:(r2)-,a
sub x1,a | x:(r2)-,x0
asr b | x:(r2)-,x1
asr a | (r1)+n1
sub x0,b | x:(r2)-,x0
sub x1,a | x:(r2)-,x1
add x0,b
add x1,a | r1,r2
move b,n5
move a,y1 ; w, left
abs a | x:(r1)+,x0 ; envelope
abs b
add b,a
sub x0,a | x0,b
nop
move a,x0
maci #>{fq(KENV)},x0,b
nop
move b,x:(r2)+
; per channel: tilt lo += k (w - lo), hi = bilinear high-pass, y = 64 (t0 w + t1 lo + t2 hi), then
; interpolator path 0 (c0, c2): the next even frame, carried in y1 and y0
''')
assert addr('env') - (addr('po0') + 8 - 1) == 0x3a, addr('env') - addr('po0') - 8
B_(f'''
lua (r7+{'$%x' % addr('wL')}),r4
do #2,>ev_chz
tfr y1,a | x:(r1)+,x0
sub x0,a | x0,b
move x:(r1)+,x1
move a,x0
maci #>{fq(KTLO)},x0,b
tfr y1,a | x:(r1)+,y0
sub x1,a | b,x:(r2)+
move b,x1
move a,x0
mpyi #>{fq(THG)},x0,a
move y1,x:(r2)+
maci #>{fq(THC)},y0,a
move n4,y0
move a,x0
mpy y0,x0,a | a,x:(r2)+
move n2,y0
mac x1,y0,a | n0,x0
mac x0,y1,a | x:(r1)+,b
asl #$6,a,a
move x:(r1)+,y0
move a,x1
tfr x1,a | x1,x:(r4)+
sub y0,a | x1,x:(r2)+
move x:(r1)+,x1
move a,x0
maci #>{fq(HB[0])},x0,b
tfr y0,a | (r4)+
sub x1,b | b,x:(r2)+
move n5,y1
move b,x0
maci #>{fq(HB[2])},x0,a
move n3,n1
move (r4)+
move a,n3
move a,x:(r2)+
ev_chz:
move n1,y1
move n3,y0
lua (r7+{'$%x' % addr('v_dgm1')}),r3
''')
B_(f'''
move (r5)+ ; the ring head moves one tick
move (r6)+n6
move #$4,n2
move r7,r1
move r7,r2
ev_end:
rts
ev_tail:
rts
''')

L_('; Per-call subroutines. Only the knob groups call these, never the frame loop.')
L_('; ev_upd: b = target, n1 = the offset of v_p: d_p = (target - v_p)/8')
lab('ev_upd')
op('move', 'r7,r1')
op('lua', '(r1+n1),r1')
op('move', 'x:(r1)+,a', comment='now')
op('sub', 'a,b', comment='target - now')
op('asr', '#$3,b,b')
op('move', 'b,x:(r1)')
op('rts')
L_('; ev_usn: the same, landing on the target when within 2^-13')
lab('ev_usn')
op('move', 'r7,r1')
op('lua', '(r1+n1),r1')
op('move', 'x:(r1),a', comment='now')
op('sub', 'a,b', comment='target - now')
op('move', 'b,x0')
op('abs', 'b')
op('cmp', '#>$000400,b')
op('bge', 'ev_uglid')
op('add', 'x0,a', comment='close: land on it')
op('move', 'a,x:(r1)+')
op('clr', 'b')
op('move', 'b,x:(r1)')
op('rts')
lab('ev_uglid')
op('tfr', 'x0,b')
op('asr', '#$3,b,b')
op('move', 'b,x:(r1+$1)')
op('rts')
L_('; ev_kth: a = a knob in the high byte (ev_ktp: a clean word) -> x0 = a = (v - 64)/63 limited to [-1, 1)')
lab('ev_kth')
op('and', '#>$ff0000,a')
op('move', 'a1,x0')
op('tfr', 'x0,a')
lab('ev_ktp')
op('sub', '#>$400000,a', comment='v/128 - 1/2')
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(128.0 / 63.0 / 4.0))
op('asl', '#$2,a,a')
op('move', 'a,x0', comment='t, limited')
op('tfr', 'x0,a')
op('rts')
L_('; ev_exq: a = v in [-1.125, 0] -> a = (2^v)^4. Clobbers x0, y0.')
lab('ev_exq')
op('move', 'a,x0')
op('mpyi', '%s,x0,a' % imm(EXP[3]))
op('add', '%s,a' % imm(EXP[2]))
op('move', 'a,y0')
op('mpy', 'y0,x0,a')
op('add', '%s,a' % imm(EXP[1]))
op('move', 'a,y0')
op('mpy', 'y0,x0,a')
op('add', '%s,a' % imm(EXP[0]))
for _ in range(2):
    op('move', 'a,x0')
    op('mpy', 'x0,x0,a')
op('rts')
L_('; ev_sin: a = m in [0, 1] -> a = sin(pi m/2). Clobbers x0, x1, y0.')
lab('ev_sin')
op('move', 'a,x0')
op('mpy', 'x0,x0,a')
op('move', 'a,x1', comment='m^2')
op('mpyi', '%s,x1,a' % imm(SINP[2] / 2))
op('add', '%s,a' % imm(SINP[1] / 2))
op('move', 'a,y0')
op('mpy', 'x1,y0,a')
op('add', '%s,a' % imm(SINP[0] / 2))
op('move', 'a,y0')
op('mpy', 'y0,x0,a', comment='s/2')
op('asl', 'a')
op('rts')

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
