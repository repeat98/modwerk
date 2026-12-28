#!/usr/bin/env python3
"""Writes echohall.asm, ECHO HALL's DSP source: python3 generate.py [--check]

An original design from published techniques: Dattorro's figure-of-eight allpass tank (JAES 1997,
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
DELAY_MAX = 13430           # samples between the heads at the top of TIME: 609 ms at full tape speed, longer as it slows
DELAY_SAMPLES = 13470       # the delay's own area holds two 12-bit samples in each word
DELAY_WORDS = DELAY_SAMPLES // 2 + 1    # the last word mirrors the first, so a read needs no wrap between its two samples
INPUT_AP = ((89, 0.70), (179, 0.70), (251, 0.625))          # one input diffuser chain for both channels
AP_MOD_TICKS = 176           # the allpass offset at full DRFT: this is most of what you hear as movement
WET_GAIN = 0.5
DIF0 = 0.67 * 127 / 128     # every allpass's gain: DIFF held at 127, where the user always had it
LCUT_LOW, LCUT_SPAN = 0.008512, 0.875795    # one-pole coefficients at 22.05 kHz: 30 Hz, and up to 7 kHz at LCUT 127
# The wet taps, after Dattorro's output table (delay, ticks, sign).
TAPS_L = [('d3', 98, 1), ('d3', 1095, 1), ('d3', 705, -1), ('d4', 735, 1), ('d1', 733, -1), ('d1', 69, -1), ('d2', 393, -1)]
TAPS_R = [('d1', 130, 1), ('d1', 1335, 1), ('d1', 452, -1), ('d2', 985, 1), ('d3', 777, -1), ('d3', 124, -1), ('d4', 44, -1)]
AP_MARGIN = AP_MOD_TICKS + 2
ECHO_MARGIN = 14
# TIME's note values: the repeat in beats, and the label the panel prints.
TIME_LABELS = ('1/16', '1/8T', '1/8', '1/8.', '1/4', '1/4.')   # the six the user picked (2026-12-04)
TIME_BEATS = (1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2)
# TIME holds 0..127 in six equal zones, so a MIDI CC sweeps every note (a 6-value select took CC 5..127 as its last).
def time_zone(m):
    """The first value of zone m: the smallest v with v * 6 // 128 == m."""
    return -(-m * 128 // len(TIME_BEATS))


FS_TICK = 22050.0
FS_BLOCK = 44100.0 / 16
# The drift, held where the user set it: DRFT 25 (depth 0.25 + 0.75 u^2, the 0.25 full from DRFT 10) and RATE 40
# (0.03 Hz + 2.97 Hz u^2, about 0.32 Hz).
DEPTH = 0.75 * (25 / 128) ** 2 + 0.25
KR = 2 * math.pi * (0.03 + 2.97 * (40 / 128) ** 2) / FS_BLOCK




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


for i, (n, _) in enumerate(INPUT_AP):
    segment(f'iL{i}', n)
TANK = dict(apa=280, d1=1976, d2=1653, apb=379, d3=1884, d4=1417)
for name in ('apa', 'apb'):
    segment(name, TANK[name] + AP_MARGIN)
for name in ('d1', 'd2', 'd3', 'd4'):
    segment(name, TANK[name] + 2)
HALL_RING = top
if HALL_RING + DELAY_WORDS > RING:
    raise SystemExit(f'the buffer holds {RING} words, the hall needs {HALL_RING} and the delay {DELAY_WORDS}')

# The X block. The first 64 are reached from r7, the proc section's only base; the rest
# only inside the frame loop, through r6 = r7 + 64.
SLOTS = {name: slot for slot, name in enumerate(['TIME', 'FDBK', 'DLY', 'BLUR', 'DCY', 'REV', '-', '-', '-', 'WIDE', 'LCUT', 'DAMP'])}
NAMES = """base head clr first dbase b_clp kq v_dk cnt prng dw dwt
t_time t_rate t_fb t_g t_clp t_wide t_hp kph
s1 c1 s2 c2 ku k2 m0 m1
v_time v_rate v_m kt kc v_fb v_g v_clp v_wide v_hp t_be t_bh v_be v_bh
dep kr decL
lp0 lp1 elp hpL
inL inR f0 f1 eL wL wR dwi pk psi wph dac ph
iL0x iR0x oL0 oR0 oL1 oR1""".split()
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


def knob(name):
    """A knob's value into x0, wherever manifest.py's order puts it: the main page's slots are whole words."""
    slot = SLOTS[name]
    if slot < 6:
        e('move    x:(r6),x0' if slot == 0 else f'move    x:(r6+${slot:x}),x0')
    elif slot % 2 == 0:
        knob_hi(0xc + (slot - 6) // 2)
    else:
        knob_mid(0xc + (slot - 6) // 2)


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




def tank_read(name, comment):
    """The line's full length back from its write: a whole number of ticks, so a plain read into a."""
    e(f'move    #>${word(SEG[name] - TANK[name]):06x},n5')
    e('move    y:(r5+n5),a', comment)


def mod_allpass(name, mod):
    """a holds nothing on entry; the input is in x1. Output in a."""
    load(mod, 'x0')
    e(f'move    #>${AP_MOD_TICKS:06x},y1')
    e('mpy     x0,y1,b')
    e(f'add     #>${word(SEG[name] - TANK[name]):06x},b')
    frac_read('b', 'a', f'read {name}')
    e('tfr     x1,a')
    e('move    b,x0')
    e(f'move    #>${q23(DIF0):06x},y1')
    e('mac     -x0,y1,a')
    e(f'move    #>${word(SEG[name]):06x},n5')
    e('move    a,y:(r5+n5)')
    e('move    a,x0')
    e('move    b,a')
    e('mac     x0,y1,a')


def gain_a():
    """a = x0 times the decay g."""
    load('v_g', 'y1')
    e('mpy     x0,y1,a')


def branch(inp, feed_in, feed_out, apm, mod, d_a, lp, d_b):
    load(inp, 'a')
    load(feed_in, 'x0')
    e('add     x0,a')
    e('move    a,x1')
    mod_allpass(apm, mod)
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


def kb(hz):
    """A coupled-form oscillator's step at the block rate."""
    return 2 * math.pi * hz / FS_BLOCK


def blur():
    """Every fourth block, with WIDE and LCUT: BLUR (main slot D) sets the drift's speed and depth."""
    note('BLUR (main slot D): the drift runs up into the audible, to 300 Hz on BLUR^2 by BLUR 100, a quarter as deep at')
    note('the top: the hall turns dense and metallic, like a swarm. At 0 the drift is the slow one it always was.')
    knob('BLUR')
    e(f'mpyi    #>${q23(0.64):06x},x0,a')
    e('asl     a')
    e('move    a,x0', 'BLUR x 1.28, limits at 1')
    e('move    x0,y0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(kb(300) - KR):06x},x0,a')
    e(f'add     #>${q23(KR):06x},a')
    store('a', 'kr')
    e('move    y0,x0')
    e(f'mpyi    #>${q23(0.75 * DEPTH):06x},x0,a')
    e('neg     a')
    e(f'add     #>${q23(DEPTH):06x},a')
    store('a', 'dep')


def build():
    note('CYCLES_FORWARD_BRANCHES')
    note('ECHO HALL (echohall): a delay running into a slowly drifting figure-of-eight tank, for FX2.')
    note('Generated by generate.py in this folder; edit that file, not this one.')
    note('')
    note('Per frame pair (44.1 kHz): L and R, the two frames averaged -> one tank tick at 22.05 kHz ->')
    note('a straight line between ticks -> added to the untouched dry frames (REV and DLY are sends).')
    note('Even frames (A) run the input diffusers and the first branch of the tank; odd frames (B) run the delay,')
    note('the second branch and the wet taps. The two arms are a MODEFORK, so cycle_count.py prices')
    note('each frame at the dearer arm.')
    note('')
    note(f'The first {RING} words of the 16K Y allocator buffer: the hall ring, one head r5 (m5 = {HALL_RING - 1}):')
    for name, off in SEG.items():
        note(f'  {name:<5} writes at r5 {off:+d}')
    note(f'  {HALL_RING} words, then the delay: {DELAY_WORDS} words of two 12-bit samples each.')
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
    e(f'add     #>${HALL_RING:06x},a')
    store('a', 'dbase')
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
    note('(slot 6 is empty: the hall always has its full size, so its four line reads need no interpolation)')
    note('The knobs are worked out in four quarters on successive calls (TIME and FDBK; DCY and REV; DLY and DAMP;')
    note('WIDE and LCUT), so a trig split never pays for all of them twice and the dearest block carries a quarter.')
    note('A knob answers at most three blocks (1.1 ms) later. The first call works out all.')
    note('kq: a bit for each quarter this call works out')
    load('first', 'a')
    e('tst     a')
    e('beq     eh_kqn')
    e('move    #>$00000f,a')
    e('bra     eh_kqs')
    e('eh_kqn:')
    load('kph', 'a')
    e('add     #>$000001,a')
    e('and     #>$000003,a')
    e('move    a1,' + X('kph'))
    e('move    a1,x0')
    e('move    #>$000001,a')
    e('btst    #0,x0')
    e('bcc     eh_kqa')
    e('asl     a')
    e('eh_kqa:')
    e('btst    #1,x0')
    e('bcc     eh_kqs')
    e('asl     #$2,a,a')
    e('eh_kqs:')
    e('move    a1,' + X('kq'))
    load('kq', 'x0')
    e('btst    #0,x0')
    e('bcc     eh_kq0e')
    note("TIME (slot 0): a note value at the project's tempo: the repeat, the same on both sides (the echoes are mono).")
    note('R = beats x 31,752,000 / tempo24 ticks, halved until it fits 1286 ms. Up to 600 ms the tape runs at full speed')
    note('and the heads move apart; above it the heads stay put and the tape slows, like a tape machine.')
    note('The speed is held at half scale: 1/2 is a sample every tick')
    top = 0.985
    r_full = top * DELAY_MAX                    # ticks between the heads at full speed, 600 ms
    s_min = 1 - 2 * 0.2666666666666667          # the slowest tape, 0.4667
    r_max = int(r_full / s_min)                 # 28,347 ticks, 1286 ms
    r_low = int(0.03 * DELAY_MAX)               # 18 ms, the shortest spacing
    knob('TIME')
    e('tfr     x0,b')
    e('and     #>$ff0000,b', 'TIME 0..127, bits 16-23: six zones')
    labels = iter('abcdefghijklmnop')
    names = {}

    def leaf(i):
        n = TIME_BEATS[i] * 31752000            # R = n / tempo24 ticks
        two_n = 2 * round(n)
        e(f'move    #>${two_n >> 24:06x},a', f'{TIME_LABELS[i]}: 2N, high word')
        e(f'move    #>${two_n & 0xffffff:06x},a0', '... and low word')
        e(f'move    #>${min(round(n / r_full), 0x7fffff):06x},y0', 'slower than this tempo the tape slows')
        e(f'move    #>${min(round(n / r_max), 0x7fffff):06x},x1', 'slower than this R passes 1286 ms')
        e(f'move    #>${q23(0.5 * r_full / n * 1024):06x},y1', 'the speed per tempo24, x 1024')
        e('bra     eh_qz')

    def tree(lo, hi):
        if lo == hi:
            leaf(lo)
            return
        mid = (lo + hi + 1) // 2
        lab = 'eh_q' + next(labels)
        e(f'cmp     #>${time_zone(mid) << 16:06x},b')
        e(f'bge     {lab}')
        tree(lo, mid - 1)
        e(f'{lab}:')
        tree(mid, hi)

    tree(0, len(TIME_BEATS) - 1)
    e('eh_qz:')
    note("tempo24 (BPM x 24) from stock's record word, halfword 31; under 30 BPM (or none) 120, over 300 BPM 300")
    e('move    x:(r6+$13),b')
    e('asr     #$8,b,b')
    e('move    b1,x0')
    e('move    x0,b', 'tempo24, clean')
    e('move    #>$0002d0,x0')
    e('cmp     x0,b')
    e('move    #>$000b40,x0')
    e('tlt     x0,b')
    e('move    #>$001c20,x0')
    e('cmp     x0,b')
    e('tgt     x0,b')
    e('move    b1,x0', 'the divisor')
    e('cmp     y0,b')
    e('blt     eh_qw', 'past 600 ms: the tape slows, no divide')
    e('andi    #$fe,ccr')
    e('do      #$18,>eh_qx', 'do, not rep')
    e('div     x0,a')
    e('eh_qx:')
    e('move    a0,x0', 'R, ticks')
    e('move    x0,a', 'clean: a0 = 0')
    e(f'move    #>${r_low:06x},x0')
    e('cmp     x0,a')
    e('tlt     x0,a')
    e('asl     #$9,a,a')
    e('move    a1,x0', 'R / 2^14')
    e(f'mpyi    #>${q23(8192 / DELAY_MAX):06x},x0,a')
    e('asl     a', 'R / 13430')
    store('a', 't_time')
    e('move    #>$400000,a')
    e('bra     eh_qv')
    e('eh_qw:')
    note('the tape slows: speed / 2 = 0.5 (600 ms / R) = tempo24 x 2^k x c; each doubling of the tempo halves R, so it stays in time')
    for _ in range(3):
        e('tfr     b,a')
        e('asl     a')
        e('cmp     x1,b', 'R past 1286 ms: halve it')
        e('tlt     a,b')
    e('move    b1,x0')
    e('mpy     x0,y1,a')
    e('asl     #$d,a,a', 'the speed, half scale')
    e(f'move    #>${q23(top):06x},b')
    store('b', 't_time')
    e('eh_qv:')
    store('a', 't_rate')
    note('FDBK (slot 1): 0.92 k up to 110; above it on to 0.995 at 127, where the repeats ring on for minutes')
    knob('FDBK')
    e('tfr     x0,a')
    e(f'cmp     #>${q23(110 / 128):06x},a')
    e('bge     eh_fbh')
    e(f'mpyi    #>${q23(0.92):06x},x0,a')
    e('bra     eh_fbd')
    e('eh_fbh:')
    e(f'sub     #>${q23(110 / 128):06x},a')
    e('move    a,x0')
    e(f'mpyi    #>${q23((0.995 - 0.92 * 110 / 128) / (17 / 128) / 2):06x},x0,a')
    e('asl     a')
    e(f'add     #>${q23(0.92 * 110 / 128):06x},a')
    e('eh_fbd:')
    store('a', 't_fb')
    e('eh_kq0e:')
    load('kq', 'x0')
    e('btst    #1,x0')
    e('bcc     eh_kq1e')
    note('DCY (slot 4): g = 0.45 + 0.53 (1 - (1 - u)^2) - 0.3 (1 - u)^8, from 0.15 to at most 0.98;')
    note('the last term only shortens the bottom of the knob')
    knob('DCY')
    e('tfr     x0,a')
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    square_to_a()
    e('move    a,x1', '(1 - u)^2')
    e('move    a,x0')
    square_to_a()
    e('move    a,x0')
    square_to_a()
    e('move    a,x0', '(1 - u)^8')
    e(f'mpyi    #>${q23(0.3):06x},x0,a')
    e('tfr     a,b')
    e('tfr     x1,a')
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.53):06x},x0,a')
    e(f'add     #>${q23(0.45):06x},a', 'v_g holds g itself: at most 0.98')
    e('sub     b,a')
    store('a', 't_g')
    note('REV (slot 5): the hall send, m^2, on what enters the hall: what is in it rings out when REV comes down')
    knob('REV')
    e('mpyi    #>$408102,x0,a')
    e('asl     a', 'v/127')
    e('move    a,x0', 'limits at 1')
    e('mpy     x0,x0,a')
    store('a', 't_bh')
    e('eh_kq1e:')
    load('kq', 'x0')
    e('btst    #2,x0')
    e('bcc     eh_kq2e')
    note('DLY (slot 2): the echo send, m^2, on what enters the delay: the repeats in it ring out when DLY comes down')
    knob('DLY')
    e('mpyi    #>$408102,x0,a')
    e('asl     a', 'v/127')
    e('move    a,x0', 'limits at 1')
    e('mpy     x0,x0,a')
    store('a', 't_be')
    note('DAMP (slot 11): line low-pass c = 0.12 + 0.88 (1 - u)^2: fully open at 0 (it was 0.98 there, which dulled the tail')
    note('on every round), and a touch brighter throughout, heard against the old law on the unit')
    knob('DAMP')
    e('tfr     x0,a')
    e('neg     a')
    e('add     #>$7fffff,a')
    e('move    a,x0')
    square_to_a()
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.88):06x},x0,a')
    e(f'add     #>${q23(0.12):06x},a')
    store('a', 'b_clp')
    e('eh_kq2e:')
    load('kq', 'x0')
    e('btst    #3,x0')
    e('bcc     eh_kq3e')
    note('WIDE (slot 9): the side signal, 0 to 1')
    knob('WIDE')
    store('x0', 't_wide')
    note('LCUT (slot 10): high-pass before the delay and the hall, 30 Hz to 7 kHz on a u^3 law')
    knob('LCUT')
    square_to_a()
    e('move    a,x0')
    e('mpy     x0,y1,a', 'u^3: y1 still holds u')
    e('move    a,x0')
    e(f'mpyi    #>${q23(LCUT_SPAN):06x},x0,a')
    e(f'add     #>${q23(LCUT_LOW):06x},a')
    store('a', 't_hp')
    blur()
    e('eh_kq3e:')
    note('The first ready call lands every ramp, so nothing glides up from zero, and returns.')
    load('first', 'a')
    e('tst     a')
    e('beq     eh_live')
    e('clr     a')
    store('a', 'first')
    load('b_clp', 'a')
    store('a', 't_clp')
    for t, v in (('t_time', 'v_time'), ('t_rate', 'v_rate'), ('t_fb', 'v_fb'), ('t_g', 'v_g'),
                 ('t_clp', 'v_clp'), ('t_wide', 'v_wide'), ('t_hp', 'v_hp'),
                 ('t_be', 'v_be'), ('t_bh', 'v_bh')):
        load(t, 'a')
        store('a', v)
    e('rts', 'and only that: its frames pass dry, like the clearing calls before it, so no block pays for every knob and the audio')
    e('eh_live:')
    note('The tape speed glides once a block, as slowly as TIME, and lands exactly: at full speed it writes every tick.')
    load('t_rate', 'a')
    load('v_rate', 'b')
    e('sub     b,a')
    e('asr     #$6,a,a')
    e('tst     a')
    e('bne     eh_rtg')
    load('t_rate', 'b')
    e('eh_rtg:')
    e('add     b,a')
    store('a', 'v_rate')
    note('A slower tape holds lower tones: what it cannot hold is taken out before it, by a steep filter that follows its speed')
    note('(one pole at 6.3 kHz x speed, 2.9 kHz at its slowest, low enough to keep 8 kHz 12 dB down; heard against a fourth-order one: as good);')
    note('left in, it folds down to tones the input never had. Its coefficient is a quadratic in u = 2 (speed - mid).')
    load('v_rate', 'a')
    e(f'sub     #>${q23(0.36666666666666664):06x},a')
    e('asl     #$2,a,a')
    e('move    a,x0')
    note('k = 1 - exp(-2 pi fc / fs), fc = 6.3 kHz x speed, fitted at the Chebyshev nodes')
    e(f'move    #>${q23(-0.10954933490907223):06x},y1')
    e('mpy     x0,y1,a')
    e(f'add     #>${q23(0.2475809998069163):06x},a')
    e('move    a,y1')
    e('mpy     x0,y1,a')
    e(f'add     #>${q23(0.7319202954146695):06x},a')
    store('a', 'kt')
    note('It is in as soon as the tape slows, so nothing changes at full speed.')
    load('v_rate', 'a')
    e('neg     a')
    e('add     #>$400000,a')
    store('a', 'v_m')
    note('The two sends land exactly once close, outside the frame loop: their ends must be exact.')
    for t, v, label in (('t_be', 'v_be', 'eh_bel'), ('t_bh', 'v_bh', 'eh_bhl')):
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
    load('kr', 'y1')
    e('mpy     x0,y1,a')
    e('asr     #$2,a,a')
    e('move    a,x1')
    e('add     y1,a')
    store('a', 'ku')
    e('move    y1,a')
    e('sub     x1,a')
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.618034):06x},x0,a')
    store('a', 'k2')
    note('Two coupled-form oscillators, once a block.')
    for s, c, k in (('s1', 'c1', 'ku'), ('s2', 'c2', 'k2')):
        load(k, 'y1')
        load(s, 'a')
        load(c, 'x0')
        e('mac     -x0,y1,a')
        store('a', s)
        e('move    a,x0')
        load(c, 'a')
        e('mac     x0,y1,a')
        store('a', c)
    note('Every line follows its own sum of the oscillators, set once a block and held for its eight ticks: the reads')
    note('interpolate, so each step is a tiny fraction of a tick (heard against a glide per tick: the same)')
    load('dep', 'y1')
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
        store('a', target)
    note('DAMP breathes with the second cosine: depth x 0.35 either way.')
    note('The knob wrote b_clp, so the breath never compounds on a block where DAMP was not worked out.')
    load('dep', 'y1')
    load('c2', 'x0')
    e('mpy     x0,y1,a')
    e('move    a,x0')
    e(f'mpyi    #>${q23(0.35):06x},x0,a', 'half the old swing, times 0.7')
    e('move    a,x0')
    load('b_clp', 'y1')
    e('mpy     x0,y1,a')
    e('add     y1,a')
    e('move    a,y1', 'limits at 1')
    store('y1', 't_clp')

    note('Every knob but TIME glides once a block: small steps, and most of the cost of gliding every tick is gone.')
    for t, v, shift in (('t_clp', 'v_clp', 3), ('t_hp', 'v_hp', 3), ('t_fb', 'v_fb', 4), ('t_g', 'v_g', 4),
                        ('t_be', 'v_be', 4), ('t_bh', 'v_bh', 4),
                        ('t_wide', 'v_wide', 4)):
        ramp(t, v, shift)
    note('The delay filter: one pole, DAMP (v_clp), times the tape pole (kt) while the tape slows (heard against the two')
    note('poles in a row: as good)')
    load('v_clp', 'a')
    store('a', 'kc')
    load('v_m', 'a')
    e('tst     a')
    e('beq     eh_kcd', 'full speed: DAMP alone')
    load('v_clp', 'x0')
    load('kt', 'y1')
    e('mpy     x0,y1,a')
    store('a', 'kc')
    e('eh_kcd:')
    e('eh_loop:')
    load('head', 'r5')
    e('move    #>$ffffff,m6')
    e(f'move    #>${HALL_RING - 1:06x},m5')
    e(f'move    #>${HALL_RING - 1:06x},m4')
    e('move    #>$1,n0')
    e('move    r7,r6')
    e('move    #>$40,n6')
    e('move    (r6)+n6', 'r6 = r7 + 64: one-word access to the upper half')
    e('do      n7,>eh_end')
    note('MODEFORK_BEGIN -- even frames read the lines (A), odd frames write them (B)')
    load('ph', 'b')
    e('tst     b')
    e('bne     eh_armb')
    note('MODEFORK_MID -- A: the first frame of the average, control ramps, input diffusers, first tank branch')
    note('the wet path is mono from here on: the delay and the hall each take the two channels summed, and every step')
    note('before the sum is linear, so one decimator and one LCUT on the sum give what two did')
    e('move    x:(r0),a')
    e('move    x:(r0+n0),b')
    e('add     b,a')
    e('asr     a')
    note('the decimator: this frame and the next averaged (heard against a halfband: as good, and cheaper)')
    store('a', 'decL')
    ramp('t_time', 'v_time', 9)
    note('the input diffusers, on what the last odd frame left: both channels through one chain, and the')
    note('figure-of-eight makes the stereo (heard against the stereo chains on the unit: no difference)')
    load('inL', 'a')
    e(f'move    #>${q23(DIF0):06x},y1', 'the diffusion, held')
    for i, (n, _) in enumerate(INPUT_AP):
        allpass(f'iL{i}', n, None)
    store('a', 'inL')
    store('a', 'inR')
    branch('inL', 'f1', 'f0', 'apa', 'm0', 'd1', 'lp0', 'd2')
    note("back to 44.1 kHz, a straight line between ticks (heard against the halfband interpolator: hardly any")
    note("difference, and far cheaper): the odd frame is the last tick's wet itself")
    load('wL', 'a')
    store('a', 'oL1')
    load('wR', 'a')
    store('a', 'oR1')
    e('move    #>$1,a')
    store('a', 'ph')
    load('oL0', 'x1')
    load('oR0', 'y0')
    e('bra     eh_join')

    note('MODEFORK_MID -- B: the second frame of the average, delay, second tank branch, wet taps; interpolator path 0')
    e('eh_armb:')
    e('move    x:(r0),a')
    e('move    x:(r0+n0),b')
    e('add     b,a')
    e('asr     a')
    load('decL', 'x0')
    e('add     x0,a')
    e('asr     #$2,a,a', 'the tick, at half scale for headroom in the delay')
    note('LCUT, before the delay and the hall')
    load('hpL', 'b')
    e('sub     b,a')
    e('move    a,x0')
    e('tfr     x0,a')
    load('v_hp', 'y1')
    e('mac     x0,y1,b')
    store('b', 'hpL')
    store('a', 'decL')
    note('the delay: one tap, which feeds back and is heard on both sides at once, on the note')
    e('move    #>$ffffff,m4', 'the delay area is linear; the hall ring modulus comes back after the write')
    for tap, ticks, sign in (('eL', DELAY_MAX, 1),):
        load('v_time', 'x0')
        e(f'move    #>${word(-ticks):06x},y1')
        e('mpy     x0,y1,a')
        load('wph', 'x0')
        e('move    #>$000002,y1')
        e('mac     x0,y1,a', 'the tape between two samples, so the reads move evenly')
        load('dwi', 'x0')
        e('add     x0,a', 'write index - delay; its fraction in a0')
        e('tst     a')
        e(f'bge     eh_rw{tap}')
        e(f'add     #>${DELAY_SAMPLES:06x},a')
        e(f'eh_rw{tap}:')
        e('clr     b')
        e('move    a0,b1')
        e('lsr     b               y:(r4)+,y1', 'the form the hall reads run; the word it fetches is not used')
        store('b', 'psi')
        e('move    a1,x0', 'the sample index')
        e('tfr     x0,a')
        e('asr     a', 'its word')
        load('dbase', 'x1')
        e('add     x1,a')
        e('move    a,r4')
        e('btst    #0,x0')
        e(f'bcs     eh_rd{tap}')
        note('an even index: the two samples are the top and bottom of one word')
        e('move    y:(r4),a')
        e('and     #>$fff000,a')
        e('move    a1,y1', 's0')
        e('move    y:(r4),a')
        e('asl     #$c,a,a')
        e('move    a1,y0', 's1')
        e(f'bra     eh_rj{tap}')
        note('an odd index: the bottom of this word and the top of the next')
        e(f'eh_rd{tap}:')
        e('move    y:(r4),a')
        e('asl     #$c,a,a')
        e('move    a1,y1', 's0')
        e('move    (r4)+')
        e('move    y:(r4),a')
        e('and     #>$fff000,a')
        e('move    a1,y0', 's1')
        e(f'eh_rj{tap}:')
        load('psi', 'x0')
        e('mpy     y0,x0,a')
        e('mac     -x0,y1,a')
        e('add     y1,a', 's0 + psi (s1 - s0)')
        store('a', tap)
    note('the repeat goes round again below 1; DAMP filters all that enters the line, so even the first repeat')
    e('move    a,x0')
    load('v_fb', 'y1')
    e('mpy     x0,y1,a')
    note('the delay takes both channels, summed above, at DLY: a send, so what is in the line rings out')
    load('decL', 'x0')
    load('v_be', 'y1')
    e('mac     x0,y1,a')
    load('elp', 'b')
    e('sub     b,a')
    e('move    a,x0')
    load('kc', 'y1')
    e('mac     x0,y1,b')
    store('b', 'elp')
    e('move    b,a')
    note('the tape: a sample falls between two ticks as it slows, so it is read off the line between them;')
    note('taken at the nearer tick it comes early or late, and the tone turns rough')
    load('dac', 'x1')
    store('a', 'dac')
    load('wph', 'a')
    load('v_rate', 'x0')
    e('add     x0,a')
    e('cmp     #>$400000,a')
    e('bge     eh_dwr')
    store('a', 'wph')
    e('bra     eh_dnw')
    e('eh_dwr:')
    e('sub     #>$400000,a')
    store('a', 'wph')
    note('how far back: what is over, over the speed; 1 / speed by 6 - 8 speed, no division')
    e('move    a,y1')
    e(f'move    #>${q23(0.75):06x},a')
    e('sub     x0,a')
    e('move    a,x0')
    e('mpy     x0,y1,a')
    e('asl     #$3,a,a')
    e('move    a,y1', 'limits at 1')
    load('dac', 'a')
    e('sub     x1,a')
    e('move    a,x0')
    load('dac', 'a')
    e('mac     -x0,y1,a')
    note('the delay write: 12 bits, rounded; every second sample the pair becomes one word')
    e('add     #>$000800,a')
    e('move    a,x0', 'limits')
    e('tfr     x0,a')
    e('and     #>$fff000,a')
    e('move    a1,x0')
    load('dwi', 'x1')
    e('btst    #0,x1')
    e('bcs     eh_dwo')
    store('x0', 'pk')
    e('bra     eh_dwk')
    e('eh_dwo:')
    e('tfr     x0,a')
    e('lsr     #$c,a')
    e('move    a1,x0')
    load('pk', 'a')
    e('or      x0,a')
    e('move    a1,x0')
    e('tfr     x1,a')
    e('asr     a', 'its word')
    e('tst     a')
    e('move    a1,x1')
    load('dbase', 'y0')
    e('tfr     y0,a')
    e('add     x1,a')
    e('move    a,r4')
    e('tfr     x0,a')
    e('move    a,y:(r4)+')
    e('tfr     x1,b')
    e('tst     b')
    e('bne     eh_dwk')
    e(f'move    #>${DELAY_SAMPLES // 2:06x},n4')
    e('tfr     y0,a')
    e('move    a,r4')
    e('lua     (r4+n4),r4')
    e('tfr     x0,a')
    e('move    a,y:(r4)+', 'the mirror of the first word')
    e('eh_dwk:')
    load('dwi', 'a')
    e('add     #>$000001,a')
    e(f'cmp     #>${DELAY_SAMPLES:06x},a')
    e('blt     eh_dwj')
    e('clr     a')
    e('eh_dwj:')
    store('a', 'dwi')
    e('eh_dnw:')
    e(f'move    #>${HALL_RING - 1:06x},m4')
    branch('inR', 'f0', 'f1', 'apb', 'm1', 'd3', 'lp1', 'd4')
    note('wet: seven taps per side across the whole tank')
    for side, taps, gain in (('wL', TAPS_L, WET_GAIN), ('wR', TAPS_R, WET_GAIN)):
        e('clr     a')
        for name, ticks, sign in taps:
            e(f'move    #>${word(SEG[name] - ticks):06x},n5')
            e('move    y:(r5+n5),b', 'the form Mini Verb runs: no module or unit has run y:(r5+n5) into x0')
            e('add     b,a' if sign > 0 else 'sub     b,a')
        e('move    a,x0')
        e(f'mpyi    #>${q23(gain):06x},x0,a')
        e('asl     a')
        e('asl     a', 'the hall returns at full level: REV sends into it')
        store('a', side)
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
    note('the echoes are mono, so they join the mid alone, once, at full level (DLY sends into the line): twice for the asl the hall had')
    load('eL', 'x0')
    e('add     x0,a')
    e('add     x0,a')
    e('move    a,x1', 'mid')
    e('add     b,a')
    store('a', 'wL')
    e('tfr     x1,a')
    e('sub     b,a')
    store('a', 'wR')
    note("the next even frame: halfway between the last tick's wet and this one")
    for w, o, prev in (('wL', 'oL0', 'iL0x'), ('wR', 'oR0', 'iR0x')):
        load(w, 'a')
        load(prev, 'x0')
        e('add     x0,a')
        e('asr     a')
        store('a', o)
        load(w, 'a')
        store('a', prev)
    note('hall input: the direct sum and the echoes, at REV, then a quarter level')
    load('decL', 'a')
    load('eL', 'x0')
    e('add     x0,a')
    e('move    a,x0')
    load('v_bh', 'y1')
    e('mpy     x0,y1,a')
    e('asr     #$2,a,a')
    store('a', 'inL')
    e('move    (r5)+', 'the ring head moves one tick')
    e('clr     a')
    store('a', 'ph')
    load('oL1', 'x1')
    load('oR1', 'y0')
    note('MODEFORK_END')
    e('eh_join:')
    note('out = dry + wet: the sends work before the delay and the hall, so the dry level never moves')
    e('move    x:(r0),a')
    e('add     x1,a')
    e('move    a,x:(r0)+')
    e('move    x:(r0),a')
    e('add     y0,a')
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
        print(f'wrote {path.name}: {len(text.splitlines())} lines, ring {top}/{RING}')
