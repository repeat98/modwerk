#!/usr/bin/env python3
"""Writes echohall.asm, ECHO HALL's DSP source: python3 generate.py [--check]

An original design from published techniques: a two-path allpass halfband
(de Soras' HIIR design formula), Dattorro's figure-of-eight allpass tank (JAES 1997,
scaled to the ring), Schroeder allpasses (1962) and a coupled-form oscillator. No code, constants or tables come from another reverb.

Only instruction forms Mini Verb or E-Verb already use. In particular every
multiply is `mpy x0,y1`, `mac x0,y1`, `mac -x0,y1`, `mpy y0,x0` or `mac y0,x0`,
the signed encodings (octabam's AGENTS.md: other orders assemble as mpysu).
"""
import math
import pathlib
import sys

FOLDER = pathlib.Path(__file__).resolve().parent
RING = 15870                # stops short of Sidechain Compressor's key window on T3 and T7
DELAY_MAX = 5300            # ticks at 22.05 kHz: 240 ms. The hall takes the rest of the ring
DELAY_R = 0.75              # the right tap, as a share of TIME
INPUT_AP_L = ((89, 0.70), (179, 0.70), (251, 0.625))        # each input channel has its own diffusers
INPUT_AP_R = ((131, 0.70), (211, 0.70), (293, 0.625))
AP_MOD_TICKS = 176           # the allpass offset at full DRFT: this is most of what you hear as movement
ECHO_WOW_TICKS = 96         # the delay tap's scale; its drift is an eighth of the second oscillator
WET_GAIN = 0.5
# The wet taps, after Dattorro's output table (delay, ticks, sign).
TAPS_L = [('d3', 111, 1), ('d3', 1240, 1), ('d3', 798, -1), ('d4', 832, 1), ('d1', 830, -1), ('d1', 78, -1), ('d2', 445, -1)]
TAPS_R = [('d1', 147, 1), ('d1', 1512, 1), ('d1', 512, -1), ('d2', 1115, 1), ('d3', 880, -1), ('d3', 140, -1), ('d4', 50, -1)]
AP_MARGIN = AP_MOD_TICKS + 2
ECHO_MARGIN = 14
FS_TICK = 22050.0
FS_BLOCK = 44100.0 / 16


def halfband(n, tbw):
    """de Soras' polyphase halfband design: n allpass coefficients, ascending."""
    k = math.tan((1 - 2 * tbw) * math.pi / 4) ** 2
    root = (1 - k * k) ** 0.25
    e = 0.5 * (1 - root) / (1 + root)
    e4 = e ** 4
    q = e * (1 + e4 * (2 + e4 * (15 + 150 * e4)))
    order = 2 * n + 1
    out = []
    for c in range(1, n + 1):
        num = sum((-1) ** i * q ** (i * (i + 1)) * math.sin((2 * i + 1) * c * math.pi / order) for i in range(12))
        den = 0.5 + sum((-1) ** i * q ** (i * i) * math.cos(2 * i * c * math.pi / order) for i in range(1, 12))
        w = (num * q ** 0.25 / den) ** 2
        x = math.sqrt((1 - w * k) * (1 - w / k)) / (1 + w)
        out.append((1 - x) / (1 + x))
    return out


C0, C1 = halfband(2, 0.1)


def q23(v):
    """A fraction as a 24-bit word."""
    return max(-0x800000, min(0x7fffff, round(v * 0x800000))) & 0xffffff


def word(v):
    """A signed integer as a 24-bit word."""
    return v & 0xffffff


# The ring: each segment moves with the head r5. A segment writes at its offset and
# reads below it, down to the next segment's offset.
SEG = {}
top = 0


def segment(name, length):
    global top
    SEG[name] = -top
    top += length + 1


segment('dly', DELAY_MAX + ECHO_MARGIN)
for i, (n, _) in enumerate(INPUT_AP_L):
    segment(f'iL{i}', n)
for i, (n, _) in enumerate(INPUT_AP_R):
    segment(f'iR{i}', n)
TANK = dict(apa=280, d1=2311, d2=1933, apb=379, d3=2203, d4=1657)
for name in ('apa', 'apb'):
    segment(name, TANK[name] + AP_MARGIN)
for name in ('d1', 'd2', 'd3', 'd4'):
    segment(name, TANK[name] + 2)
if top > RING:
    raise SystemExit(f'the ring holds {RING} words, the segments need {top}')

# The X block. The first 64 are reached from r7, the proc section's only base; the rest
# only inside the frame loop, through r6 = r7 + 64.
NAMES = """base head clr first ph cnt prng dw dwt
t_time t_size t_fb t_g t_clp t_blnd t_wg t_dg t_wide t_hp t_depth depth v_wg v_dg
s1 c1 s2 c2 ku k1 k2 m0 m1 dm0 dm1 wow dwow
v_time v_size v_fb v_g v_clp v_blnd v_wide v_hp t_be t_bh v_be v_bh
lp0 lp1 elp hpL hpR d0x d0y d1x d1y decL
d0xR d0yR d1xR d1yR decR inL inR dcL dcL0 dcR dcR0 f0 f1 t0 eL eR wL wR
iL0x iL0y iL1x iL1y iR0x iR0y iR1x iR1y oL0 oR0 oL1 oR1""".split()
if len(NAMES) > 0x84:
    raise SystemExit('r7 past $83 hangs the unit')
INDEX = {n: i for i, n in enumerate(NAMES)}
PROC_ONLY_LIMIT = INDEX['lp0']
if PROC_ONLY_LIMIT > 64:
    raise SystemExit('the proc section reaches only the first 64 words')


def X(name):
    i = INDEX[name]
    return f'x:(r7+${i:x})' if i < 64 else f'x:(r6+${i - 64:x})'


lines = []


def e(text, comment=None):
    body = '        ' + text if not text.endswith(':') else text
    lines.append(f'{body:<48}; {comment}' if comment else body)


def note(text):
    lines.append('; ' + text)


def load(name, reg):
    e(f'move    {X(name)},{reg}')


def store(reg, name):
    e(f'move    {reg},{X(name)}')


def ramp(target, value, shift):
    """value += (target - value) >> shift, once a tick."""
    load(target, 'a')
    load(value, 'b')
    e('sub     b,a')
    e(f'asr     #${shift:x},a,a')
    e('add     b,a')
    store('a', value)


def knob_hi(offset):
    """Page 2's even slots, bits 16-23: masked, because an LFO leaves the low byte dirty."""
    e(f'move    x:(r6+${offset:x}),a')
    e('and     #>$ff0000,a')
    e('move    a1,x0')


def knob_mid(offset):
    """Page 2's odd slots, bits 8-15."""
    e(f'move    x:(r6+${offset:x}),a')
    e('and     #>$00ff00,a')
    e('asl     #$8,a,a')
    e('move    a1,x0')


def square_to_a():
    """a = x0 squared, through the signed form. x0 must not be negative."""
    e('move    x0,y1')
    e('mpy     x0,y1,a')


def frac_read(acc, other, comment):
    """acc holds a ring offset with its fraction in the low word: reads the line into acc."""
    e(f'move    {acc}1,n5', comment)
    e(f'clr     {other}')
    e(f'move    {acc}0,{other}1', 'the fraction, into a clean accumulator')
    e('lua     (r5+n5),r4')
    e(f'lsr     {other}         y:(r4)+,y1', 'psi ; s0')
    e(f'move    {other},x0      y:(r4),y0', 'psi ; s1')
    e(f'mpy     y0,x0,{acc}')
    e(f'mac     -x0,y1,{acc}')
    e(f'add     y1,{acc}', 's0 + psi (s1 - s0)')


def allpass(seg, length, gain):
    """Schroeder allpass with a as its input and output. y1 holds the gain; b and x0 are used."""
    if gain is not None:
        e(f'move    #>${q23(gain):06x},y1')
    e(f'move    #>${word(SEG[seg] - length):06x},n5')
    e('move    y:(r5+n5),b')
    e('move    b,x0')
    e('mac     -x0,y1,a')
    e(f'move    #>${word(SEG[seg]):06x},n5')
    e('move    a,y:(r5+n5)')
    e('move    a,x0')
    e('move    b,a')
    e('mac     x0,y1,a')


def halfband_path(coef, xprev, yprev):
    """a = c (a - y[n-1]) + x[n-1]. Clobbers x0, x1, y1."""
    e('move    a,x1')
    load(yprev, 'x0')
    e('sub     x0,a')
    e('move    a,x0')
    e(f'move    #>${q23(coef):06x},y1')
    e('mpy     x0,y1,a')
    load(xprev, 'x0')
    e('add     x0,a')
    store('a', yprev)
    store('x1', xprev)


def tank_read(name, comment):
    load('v_size', 'x0')
    e(f'move    #>${word(-TANK[name]):06x},y1')
    e('mpy     x0,y1,a')
    e(f'add     #>${word(SEG[name]):06x},a')
    frac_read('a', 'b', comment)


def mod_allpass(name, mod, gain):
    """a holds nothing on entry; the input is in x1. Output in a."""
    load(mod, 'x0')
    e(f'move    #>${AP_MOD_TICKS:06x},y1')
    e('mpy     x0,y1,b')
    e(f'add     #>${word(SEG[name] - TANK[name]):06x},b')
    frac_read('b', 'a', f'read {name}')
    e('tfr     x1,a')
    e('move    b,x0')
    e(f'move    #>${q23(gain):06x},y1')
    e('mac     -x0,y1,a')
    e(f'move    #>${word(SEG[name]):06x},n5')
    e('move    a,y:(r5+n5)')
    e('move    a,x0')
    e('move    b,a')
    e('mac     x0,y1,a')


def gain_a():
    """a = x0 times the decay; v_g holds 2g/3."""
    load('v_g', 'y1')
    e('mpy     x0,y1,a')
    e('move    a,x1')
    e('asr     a')
    e('add     x1,a')


def branch(inp, feed_in, feed_out, apm, mod, d_a, lp, d_b):
    load(inp, 'a')
    load(feed_in, 'x0')
    e('add     x0,a')
    e('move    a,x1')
    mod_allpass(apm, mod, 0.7)
    e(f'move    #>${word(SEG[d_a]):06x},n5')
    e('move    a,y:(r5+n5)')
    tank_read(d_a, f'read {d_a}')
    load(lp, 'b')
    e('sub     b,a')
    e('move    a,x0')
    load('v_clp', 'y1')
    e('mac     x0,y1,b')
    store('b', lp)
    e('move    b,x0')
    gain_a()
    e(f'move    #>${word(SEG[d_b]):06x},n5')
    e('move    a,y:(r5+n5)')
    tank_read(d_b, f'read {d_b}')
    e('move    a,x0')
    gain_a()
    store('a', feed_out)


def build():
    note('CYCLES_FORWARD_BRANCHES')
    note('ECHO HALL (echohall): a delay running into a slowly drifting figure-of-eight tank, for FX2.')
    note('Generated by generate.py in this folder; edit that file, not this one.')
    note('')
    note('Per frame pair (44.1 kHz): L and R -> halfband decimators -> one tank tick at 22.05 kHz ->')
    note('halfband interpolator -> equal-power mix with the untouched dry frames.')
    note('Even frames (A) run the input diffusers and the first branch of the tank; odd frames (B) run the delay,')
    note('the second branch and the wet taps. The two arms are a MODEFORK, so cycle_count.py prices')
    note('each frame at the dearer arm.')
    note('')
    note(f'Ring: the first {RING} words of the 16K Y allocator buffer, one head r5 (m5 = {RING - 1}):')
    for name, off in SEG.items():
        note(f'  {name:<5} writes at r5 {off:+d}')
    note(f'  {top} of {RING} words.')
    note('')
    e('')
    lines.pop()
    e('init:')
    e('move    #>$ffffff,m4')
    e('move    r7,r4')
    e('clr     a')
    e(f'do      #${len(NAMES):x},>eh_izro')
    e('move    a,x:(r4)+')
    e('eh_izro:')
    e('nop')
    e('move    x:>$213,r4', "this instance's allocator entry")
    e('move    x:(r4),a')
    store('a', 'base')
    store('a', 'head')
    e('move    #>$000080,a', '128 dry calls, the last 124 clear 128 words each')
    store('a', 'clr')
    e('move    #>$000001,a', 'the first ready call lands every value on its knob')
    store('a', 'first')
    e('move    #>$5ac3e7,a', 'the wander generator seed')
    store('a', 'prng')
    e(f'move    #>${q23(0.9):06x},a', 'the oscillators start at this amplitude')
    store('a', 's1')
    store('a', 'c2')
    e('rts')
    e('')
    lines.pop()
    e('proc:')
    e('move    a1,y0', "the dispatcher's flag: nonzero for a block's main call, 0 for a split sub-call")
    note('Bounded clearing, 128 words per call: dry until the ring is clean.')
    load('clr', 'a')
    e('tst     a')
    e('beq     eh_ready')
    e('sub     #$1,a')
    store('a', 'clr')
    e('cmp     #>$00007c,a')
    e('bge     eh_clrx', 'a dry call that clears nothing')
    e('asl     #$7,a,a')
    load('base', 'x0')
    e('add     x0,a')
    e('move    a,r4')
    e(f'move    #>${RING - 1:06x},m4', 'the first clearing call wraps two words to the ring start')
    e('clr     a')
    e('do      #128,>eh_clrd')
    e('move    a,y:(r4)+')
    e('eh_clrd:')
    e('nop')
    e('move    #>$ffffff,m4')
    e('eh_clrx:')
    e('rts')
    e('eh_ready:')
    load('first', 'x0')
    e('tfr     y0,a')
    e('add     x0,a')
    e('tst     a')
    e('beq     eh_loop', 'a split sub-call only continues the ramps')
    note('TIME (slot 0): 0.03 + 0.97 u^2 of the longest delay, about 7 ms to 237 ms')
    e('move    x:(r6),x0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.97):06x},x0,a')
    e(f'add     #>${q23(0.03):06x},a')
    store('a', 't_time')
    note('FDBK (slot 1): up to 0.92, so the repeats always decay')
    e('move    x:(r6+$1),x0')
    e(f'mpyi    #>${q23(0.92):06x},x0,a')
    store('a', 't_fb')
    note('SIZE (slot 2): the tank delays from 0.06 + 0.94 u^2 of their length; the wet taps stay put, a whole-tick jump is a step')
    e('move    x:(r6+$2),x0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.94):06x},x0,a')
    e(f'add     #>${q23(0.06):06x},a')
    store('a', 't_size')
    note('DCY (slot 3): g = 0.45 + 0.53 (1 - (1 - u)^2), at most 0.98')
    e('move    x:(r6+$3),a')
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    square_to_a()
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.53 * 2 / 3):06x},x0,a')
    e(f'add     #>${q23(0.45 * 2 / 3):06x},a', 'v_g holds 2g/3; gain_a restores g')
    store('a', 't_g')
    note('DRFT (slot 4): depth 0.25 + 0.75 u^2')
    e('move    x:(r6+$4),x0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.75):06x},x0,a')
    e(f'add     #>${q23(0.25):06x},a')
    store('a', 't_depth')
    note('MIX (slot 5): equal power, wg = sin(pi m/2), dg = cos(pi m/2); 0 is the exact dry')
    e('move    x:(r6+$5),x0')
    e('mpyi    #>$408102,x0,a')
    e('asl     a', 'v/127')
    store('a', 't_dg')
    e('bsr     eh_sin')
    e('move    a,x0', 'limits at 1')
    e('move    x0,' + X('t_wg'))
    load('t_dg', 'b')
    e('move    #>$7fffff,a')
    e('sub     b,a', '1 - m')
    e('bsr     eh_sin')
    e('move    a,x0', 'limits at 1, so m = 0 gives exactly dg - 1 = 0')
    e('tfr     x0,a')
    e('sub     #>$7fffff,a')
    store('a', 't_dg')
    note('BLND (slot 6): echoes against the direct signal in the hall, and the echoes heard')
    knob_hi(0xc)
    store('x0', 't_blnd')
    note('and the balance heard, equal power: 0 is only the hall, 127 only the echoes')
    e('mpyi    #>$408102,x0,a')
    e('asl     a', 'v/127')
    store('a', 't_bh')
    e('bsr     eh_sin')
    e('move    a,x0', 'limits at 1')
    store('x0', 't_be')
    load('t_bh', 'b')
    e('move    #>$7fffff,a')
    e('sub     b,a', '1 - m')
    e('bsr     eh_sin')
    e('move    a,x0', 'limits at 1')
    store('x0', 't_bh')
    note('DAMP (slot 7): line low-pass c = 0.08 + 0.90 (1 - u)^2')
    knob_mid(0xc)
    e('tfr     x0,a')
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.90):06x},x0,a')
    e(f'add     #>${q23(0.08):06x},a')
    store('a', 't_clp')
    note('RATE (slot 8): the first oscillator, 0.03 Hz to 3 Hz on a u^2 law')
    knob_hi(0xd)
    square_to_a()
    e('move    a,x0')
    kmin = 2 * math.pi * 0.03 / FS_BLOCK
    kmax = 2 * math.pi * 3.0 / FS_BLOCK
    e(f'mpyi    #>${q23(kmax - kmin):06x},x0,a')
    e(f'add     #>${q23(kmin):06x},a')
    store('a', 'ku')
    note('WIDE (slot 9): the side signal, 0 to 1')
    knob_mid(0xd)
    store('x0', 't_wide')
    note('LCUT (slot 10): high-pass before the delay and the hall, c = 0.003 + 0.22 u^2, about 10 Hz to 860 Hz')
    knob_hi(0xe)
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.22):06x},x0,a')
    e(f'add     #>${q23(0.003):06x},a')
    store('a', 't_hp')
    note('The first ready call lands every ramp, so nothing glides up from zero.')
    load('first', 'a')
    e('tst     a')
    e('beq     eh_live')
    e('clr     a')
    store('a', 'first')
    for t, v in (('t_time', 'v_time'), ('t_size', 'v_size'), ('t_fb', 'v_fb'), ('t_g', 'v_g'),
                 ('t_clp', 'v_clp'), ('t_blnd', 'v_blnd'), ('t_wide', 'v_wide'), ('t_hp', 'v_hp'),
                 ('t_wg', 'v_wg'), ('t_dg', 'v_dg'), ('t_depth', 'depth'), ('t_be', 'v_be'), ('t_bh', 'v_bh')):
        load(t, 'a')
        store('a', v)
    e('eh_live:')
    note('MIX and the balance land exactly once close, outside the frame loop: their ends must be exact.')
    for t, v, label in (('t_wg', 'v_wg', 'eh_wgl'), ('t_dg', 'v_dg', 'eh_dgl'), ('t_be', 'v_be', 'eh_bel'), ('t_bh', 'v_bh', 'eh_bhl')):
        load(t, 'a')
        load(v, 'b')
        e('sub     b,a')
        e('abs     a')
        e('cmp     #>$000400,a')
        e(f'bge     {label}')
        load(t, 'a')
        store('a', v)
        e(f'{label}:')
    note('Slow wander: a new random target every 256 blocks (93 ms), followed for about as long,')
    note('moves the two oscillators apart and together, so the pattern never comes round again.')
    load('cnt', 'a')
    e('add     #>$000001,a')
    e('and     #>$0000ff,a')
    e('move    a1,' + X('cnt'))
    e('move    a1,x0')
    e('tfr     x0,a')
    e('tst     a')
    e('bne     eh_nornd')
    note('xorshift 5/9/11 (Marsaglia; full period on 24 bits)')
    load('prng', 'a')
    e('move    a1,x0')
    e('asl     #$5,a,a')
    e('eor     x0,a')
    e('move    a1,x0')
    e('lsr     #$9,a')
    e('eor     x0,a')
    e('move    a1,x0')
    e('asl     #$b,a,a')
    e('eor     x0,a')
    e('move    a1,' + X('prng'))
    e('move    a1,' + X('dwt'))
    e('eh_nornd:')
    load('dwt', 'a')
    load('dw', 'b')
    e('sub     b,a')
    e('asr     #$8,a,a')
    e('add     b,a')
    store('a', 'dw')
    note('k1 = ku (1 + w/4), k2 = 0.618 ku (1 - w/4)')
    e('move    a,x0')
    load('ku', 'y1')
    e('mpy     x0,y1,a')
    e('asr     #$2,a,a')
    e('move    a,x1')
    e('add     y1,a')
    store('a', 'k1')
    e('move    y1,a')
    e('sub     x1,a')
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.618034):06x},x0,a')
    store('a', 'k2')
    note('Two coupled-form oscillators, once a block.')
    for s, c, k in (('s1', 'c1', 'k1'), ('s2', 'c2', 'k2')):
        load(k, 'y1')
        load(s, 'a')
        load(c, 'x0')
        e('mac     -x0,y1,a')
        store('a', s)
        e('move    a,x0')
        load(c, 'a')
        e('mac     x0,y1,a')
        store('a', c)
    note('DRFT glides per block; every line follows its own sum of the oscillators, ramped over')
    note('the eight ticks of a block.')
    ramp('t_depth', 'depth', 4)
    load('depth', 'y1')
    for target, plus, minus, sign in (('m0', 's1', 's2', 1), ('m1', 'c1', 's2', -1)):
        load(plus, 'a')
        load(minus, 'x0')
        if sign == 1:
            e('add     x0,a')
        elif sign == -1:
            e('sub     x0,a')
        else:
            e('add     x0,a')
            e('neg     a')
        e('asr     a')
        e('move    a,x0')
        e('mpy     x0,y1,a')
        load(target, 'b')
        e('sub     b,a')
        e('asr     #$3,a,a')
        store('a', 'd' + target)
    note('The delay tap wanders much less: an eighth of the second oscillator.')
    load('s2', 'x0')
    e('mpy     x0,y1,a')
    e('asr     #$3,a,a')
    load('wow', 'b')
    e('sub     b,a')
    e('asr     #$3,a,a')
    store('a', 'dwow')
    note('DAMP breathes with the second cosine, 11% either way at DRFT 0, 45% at 127.')
    load('c2', 'x0')
    e('mpy     x0,y1,a')
    e('asr     a')
    e('move    a,x0')
    load('t_clp', 'y1')
    e('mpy     x0,y1,a')
    e('add     y1,a')
    e('move    a,y1', 'limits at 1')
    store('y1', 't_clp')

    e('eh_loop:')
    load('head', 'r5')
    e('move    #>$ffffff,m6')
    e(f'move    #>${RING - 1:06x},m5')
    e(f'move    #>${RING - 1:06x},m4')
    e('move    #>$1,n0')
    e('move    r7,r6')
    e('move    #>$40,n6')
    e('move    (r6)+n6', 'r6 = r7 + 64: one-word access to the upper half')
    e('do      n7,>eh_end')
    note('MODEFORK_BEGIN -- even frames read the lines (A), odd frames write them (B)')
    load('ph', 'b')
    e('tst     b')
    e('bne     eh_armb')
    note('MODEFORK_MID -- A: decimator path 1, control ramps, input diffusers, first tank branch')
    e('move    x:(r0),a')
    halfband_path(C1, 'd1x', 'd1y')
    store('a', 'decL')
    e('move    x:(r0+n0),a')
    halfband_path(C1, 'd1xR', 'd1yR')
    store('a', 'decR')
    ramp('t_time', 'v_time', 9)
    ramp('t_size', 'v_size', 12)
    ramp('t_fb', 'v_fb', 6)
    ramp('t_g', 'v_g', 6)
    ramp('t_clp', 'v_clp', 6)
    for m in ('m0', 'm1', 'wow'):
        load(m, 'a')
        load('d' + m, 'x0')
        e('add     x0,a')
        store('a', m)
    note('the input diffusers, on what the last odd frame left')
    load('inL', 'a')
    for i, (n, g) in enumerate(INPUT_AP_L):
        allpass(f'iL{i}', n, g)
    store('a', 'inL')
    load('inR', 'a')
    for i, (n, g) in enumerate(INPUT_AP_R):
        allpass(f'iR{i}', n, g)
    store('a', 'inR')
    branch('inL', 'f1', 'f0', 'apa', 'm0', 'd1', 'lp0', 'd2')
    note("interpolator path 1 on the last tick's wet: the odd frame's output")
    load('wL', 'a')
    halfband_path(C1, 'iL1x', 'iL1y')
    store('a', 'oL1')
    load('wR', 'a')
    halfband_path(C1, 'iR1x', 'iR1y')
    store('a', 'oR1')
    e('move    #>$1,a')
    store('a', 'ph')
    load('oL0', 'x1')
    load('oR0', 'y0')
    e('bra     eh_join')

    note('MODEFORK_MID -- B: decimator path 0, delay, second tank branch, wet taps; interpolator path 0')
    e('eh_armb:')
    for side, dx, dy, d in (('x:(r0)', 'd0x', 'd0y', 'decL'), ('x:(r0+n0)', 'd0xR', 'd0yR', 'decR')):
        e(f'move    {side},a')
        halfband_path(C0, dx, dy)
        load(d, 'x0')
        e('add     x0,a')
        e('asr     #$2,a,a', 'the tick, at half scale for headroom in the delay')
        note('LCUT, before the delay and the hall')
        hp = 'hpL' if d == 'decL' else 'hpR'
        load(hp, 'b')
        e('sub     b,a')
        e('move    a,x0')
        e('tfr     x0,a')
        load('v_hp', 'y1')
        e('mac     x0,y1,b')
        store('b', hp)
        store('a', d)
    ramp('t_blnd', 'v_blnd', 6)
    ramp('t_be', 'v_be', 5)
    ramp('t_bh', 'v_bh', 5)
    ramp('t_wide', 'v_wide', 6)
    ramp('t_hp', 'v_hp', 6)
    ramp('t_wg', 'v_wg', 5)
    ramp('t_dg', 'v_dg', 5)
    note('the delay: two taps on one line; the left tap feeds back')
    for tap, ticks, sign in (('eR', round(DELAY_MAX * DELAY_R), -1), ('eL', DELAY_MAX, 1)):
        load('v_time', 'x0')
        e(f'move    #>${word(-ticks):06x},y1')
        e('mpy     x0,y1,a')
        load('wow', 'x0')
        e(f'move    #>${word(sign * ECHO_WOW_TICKS):06x},y1')
        e('mac     x0,y1,a')
        frac_read('a', 'b', f'read {tap}')
        store('a', tap)
    note('the repeat loses highs and goes round again below 1; an allpass here rang like metal over many passes')
    load('elp', 'b')
    e('sub     b,a')
    e('move    a,x0')
    load('v_clp', 'y1')
    e('mac     x0,y1,b')
    store('b', 'elp')
    e('move    b,a')
    e('move    a,x0')
    load('v_fb', 'y1')
    e('mpy     x0,y1,a')
    e('move    a,x1')
    note('the delay takes both channels')
    load('decL', 'a')
    load('decR', 'x0')
    e('add     x0,a')
    e('asr     a')
    e('add     x1,a')
    e('move    a,y:(r5)', 'the delay write')
    note('hall inputs: each channel crossfaded into its echo by BLND, then a quarter level')
    for dec, tap, inp in (('decL', 'eL', 'inL'), ('decR', 'eR', 'inR')):
        load(dec, 'a')
        load(tap, 'x0')
        e('sub     x0,a')
        e('move    a,x0')
        load('v_blnd', 'y1')
        e('mac     -x0,y1,a', '(1 - b)(direct - echo)')
        load(tap, 'x0')
        e('add     x0,a')
        e('asr     #$2,a,a')
        store('a', inp)
    branch('inR', 'f0', 'f1', 'apb', 'm1', 'd3', 'lp1', 'd4')
    note('wet: seven taps per side across the whole tank, crossfaded with the echoes')
    for side, taps, tap, dc in (('wL', TAPS_L, 'eL', 'dcL'), ('wR', TAPS_R, 'eR', 'dcR')):
        e('clr     a')
        for name, ticks, sign in taps:
            e(f'move    #>${word(SEG[name] - ticks):06x},n5')
            e('move    y:(r5+n5),b', 'the form Mini Verb runs: no module or unit has run y:(r5+n5) into x0')
            e('add     b,a' if sign > 0 else 'sub     b,a')
        e('move    a,x0')
        e(f'mpyi    #>${q23(WET_GAIN):06x},x0,a')
        e('asl     a')
        e('move    a,x0')
        load('v_bh', 'y1')
        e('mpy     x0,y1,a', 'the hall, at its share of BLND')
        load(tap, 'x0')
        load('v_be', 'y1')
        e('mac     x0,y1,a', 'the echoes, at theirs')
        e('asl     a')
        store('a', side)
        load(dc, 'b')
        e(f'move    {X(dc + "0")},b0')
        e('sub     b,a')
        store('a', side)
        e('move    a,x0')
        e(f'maci    #>${q23(0.0015):06x},x0,b', 'about 5 Hz')
        e(f'move    b0,{X(dc + "0")}')
        store('b', dc)
    load('wL', 'a')
    load('wR', 'x0')
    e('sub     x0,a')
    e('asr     a')
    e('move    a,x0')
    load('v_wide', 'y1')
    e('mpy     x0,y1,b', 'side')
    load('wL', 'a')
    load('wR', 'x0')
    e('add     x0,a')
    e('asr     a')
    e('move    a,x1', 'mid')
    e('add     b,a')
    store('a', 'wL')
    e('tfr     x1,a')
    e('sub     b,a')
    store('a', 'wR')
    note("interpolator path 0: the next even frame's output")
    load('wL', 'a')
    halfband_path(C0, 'iL0x', 'iL0y')
    store('a', 'oL0')
    load('wR', 'a')
    halfband_path(C0, 'iR0x', 'iR0y')
    store('a', 'oR0')
    e('move    (r5)+', 'the ring head moves one tick')
    e('clr     a')
    store('a', 'ph')
    load('oL1', 'x1')
    load('oR1', 'y0')
    note('MODEFORK_END')
    e('eh_join:')
    note('out = dry (1 + dgm1) + wet wg')
    e('move    y0,' + X('t0'), 'the right wet: the mix needs y0 free')
    e('move    x:(r0),x0')
    e('tfr     x0,a')
    load('v_dg', 'y1')
    e('mac     x0,y1,a')
    e('move    x1,x0')
    load('v_wg', 'y1')
    e('mac     x0,y1,a')
    e('move    a,x:(r0)+')
    e('move    x:(r0),x0')
    e('tfr     x0,a')
    load('v_dg', 'y1')
    e('mac     x0,y1,a')
    load('t0', 'x0')
    load('v_wg', 'y1')
    e('mac     x0,y1,a')
    e('move    a,x:(r0)+')
    e('eh_end:')
    e('nop')
    store('r5', 'head')
    e('move    #>$ffffff,m4')
    e('move    #>$ffffff,m5')
    e('move    #>$ffffff,m6')
    e('rts')
    e('')
    lines.pop()
    note('eh_sin: a = m in [0, 1] -> a = sin(pi m/2), a Taylor series. Clobbers x0, y0, y1.')
    e('eh_sin:')
    e('move    a,y0')
    e('move    a,x0')
    e('move    a,y1')
    e('mpy     x0,y1,a', 'm^2')
    e('move    a,x0')
    e(f'move    #>${q23(0.039843 * 2):06x},y1', 's/2 = m (0.785398 - 0.322982 m^2 + 0.039843 m^4)')
    e('mpy     x0,y1,a')
    e('asr     a')
    e(f'add     #>${q23(-0.322982):06x},a')
    e('move    a,y1')
    e('mpy     x0,y1,a')
    e(f'add     #>${q23(0.785398):06x},a')
    e('move    a,x0')
    e('mpy     y0,x0,a')
    e('asl     a')
    e('rts')
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    text = build()
    path = FOLDER / 'echohall.asm'
    if '--check' in sys.argv:
        if path.read_text() != text:
            raise SystemExit('echohall.asm is not what generate.py writes')
        print('echohall.asm matches generate.py')
    else:
        path.write_text(text, newline='\n')
        print(f'wrote {path.name}: {len(text.splitlines())} lines, ring {top}/{RING}, halfband {C0:.6f} {C1:.6f}')
