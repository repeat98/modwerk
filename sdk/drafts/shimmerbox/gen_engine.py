#!/usr/bin/env python3
"""Writes engine.asm from reference.py's constants and ring layout: python3 -B gen_engine.py.

verify.py holds the result to the model bit for bit; edit this file (and reference.py), not engine.asm. Every form
here appears in a published effect: x:(r7+$nn) state, x:(r0)+ / x:(r0)- for the frame, y:(rn)+nn / y:(rn)+ /
y:(rn) for the ring, move (rn)+nn, move r5,r1, do #n and do n7, signed mpy/mac x0,y1 (and -x0,y1), no rep.
"""
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

X = R.X


def h(v):
    return "$%06x" % (v & 0xffffff)


def S(name):
    return "x:(r7+$%02x)" % X[name]


def D(j):
    return "x:(r7+$%02x)" % R.DSLOT[j]


class Asm:
    def __init__(self):
        self.lines = []

    def __call__(self, *ins):
        for i in ins:
            if i.endswith(":"):
                self.lines.append(i)
            else:
                op, _, rest = i.partition(" ")
                self.lines.append("        %-8s%s" % (op, rest.strip()) if rest else "        " + op)

    def c(self, text):
        self.lines.append("; " + text)

    def text(self):
        return "\n".join(self.lines) + "\n"


A = Asm()


def snap(src="x1"):
    """On the first call (not yet seeded) a = the target in src."""
    A(f"move {S('SEED')},b", "tst b", f"teq {src},a")


def glide(name, sh, src="x1"):
    """name += (target - name) >> sh, the target in src; the first call takes the target."""
    A(f"move {S(name)},x0", f"move {src},a", "sub x0,a", f"asr #{sh},a,a" if sh > 1 else "asr a", "add x0,a")
    snap(src)
    A(f"move a,{S(name)}")


def frz_to(value_reg):
    """While FRZE holds, a = value_reg (b is used)."""
    A(f"move {S('FRZ')},b", "tst b", f"tne {value_reg},a")


def knob(off, mask=0x7f0000, low=False):
    """A parameter word, masked, as value << 16 in a1 (and moved raw to x0)."""
    if low:
        A(f"move x:(r6+${off:x}),a", "and #>$007f00,a", "asl #8,a,a", "move a1,x0")
    else:
        A(f"move x:(r6+${off:x}),a", f"and #>{h(mask)},a", "move a1,x0")


def square_curve(span, base):
    """a = base + span x0^2 (x0 the knob)."""
    A("move x0,y1", "mpy x0,y1,a", "move a,x0", f"move #>{h(span)},y1", "mpy x0,y1,a", f"add #>{h(base)},a")


def allpass(acc, other, rd_delta, g, wr_delta):
    """In acc; d read (the pointer at the read, moved by rd_delta to the write), v = in - g d written (moved by
    wr_delta on), out = d + g v in other. A delta is ('imm', value) or ('x', slot)."""
    load_n5(rd_delta)
    A("move y:(r5)+n5,x0", f"move #>{h(g)},y1", f"mac -x0,y1,{acc}")
    load_n5(wr_delta)
    A(f"move {acc},y:(r5)+n5", f"tfr x0,{other}", f"move {acc},x0", f"mac x0,y1,{other}")


def load_n5(delta):
    kind, v = delta
    A(f"move #>{h(v)},n5" if kind == "imm" else f"move {D(v)},n5")


def delta(j):
    """The pointer's move from ACCESS[j] to ACCESS[j + 1]: a slot when either end can change, else immediate."""
    if j in R.DSLOT:
        return ("x", j)
    a, b = R.ACCESS[j], R.ACCESS[j + 1]
    return ("imm", (R.SEG[b[1]] + b[3]) - (R.SEG[a[1]] + a[3]))


def idx(name):
    return [a[0] for a in R.ACCESS].index(name)


def head(kv):
    """One head: x0 the phase; b = its interpolated word (an accumulator)."""
    A(f"move {S('LCUR')},y1", "mpy x0,y1,a", "move a1,b", f"add #>{h(kv)},b", "move b1,n1", "move a0,b", "lsr b",
      "move b1,y1", "move r5,r1", "move (r1)+n1", "move y:(r1)+,x1", "move y:(r1),b", "sub x1,b", "move b,x0",
      "mpy x0,y1,b", "add x1,b")


def voice(p, inc, kv):
    """The voice whose phase is at p: its two heads crossfaded; b = the voice (an accumulator)."""
    A(f"move {S(p)},a", f"move {S(inc)},x0", "add x0,a", "and #>$7fffff,a", f"move a1,{S(p)}", "move a1,x0")
    head(kv)
    A(f"move b,{S('HA')}", f"move {S(p)},a", "move #>$400000,x0", "eor x0,a", "move a1,x0")
    head(kv)
    A("move b,x1", f"move {S(p)},a", "sub #>$400000,a", "abs a", "asl a", "move a,y1", "move x1,x0", "mpy x0,y1,b",
      "move #>$7fffff,a", "sub y1,a", "move a,y1", f"move {S('HA')},x0", "mac x0,y1,b")


def onepole(state, src, k):
    """state += k (src - state); a = the accumulator, the state stored limited. k: an immediate or a state name."""
    A(f"move {S(state)},a", f"move {src},b", "sub a,b", "move b,x0",
      f"move #>{h(k)},y1" if isinstance(k, int) else f"move {S(k)},y1", "mac x0,y1,a", f"move a,{S(state)}")


def wide(state, k, load=True):
    """A slow one-pole in 48 bits: x0 = e, a = state (word and low word) + k e, stored back. load=False: a already
    holds the state's word (its low word is loaded here)."""
    if load:
        A(f"move {S(state)},a")
    A(f"move {S(state + 'L')},a0", f"move #>{h(k)},y1" if isinstance(k, int) else f"move {S(k)},y1", "mac x0,y1,a",
      f"move a,{S(state)}", f"move a0,{S(state + 'L')}")


HEADER = f"""; SHIMMERBOX -- an original shimmer reverb for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track's mono sum is low-passed and taken to half rate (a tick every two
; samples), DC-blocked, held in a pre-delay (PDLY) and passed through four
; input diffusers into a tank: two halves in a figure of eight, each a
; modulated allpass (MOD), a delay, a damping low-pass (TONE), the decay gain
; (DCY), a second allpass and a delay into the other half (the left half also
; blocks DC). SIZE scales every tank line and tap. The halves run on alternate
; samples (phase A: the input, the left half and voice 1; phase B: the right
; half, the eight taps and voice 2), so each sample does half a tick. The
; left half's end, low-passed, is written to the shifter's line, which one or
; two voices (INTV) read with two heads each, half a window (GLIT) apart,
; crossfading; the voices, high-passed (LOW), are the shimmer. On its way into
; the right half the left's end becomes end + SHIM (shimmer - end), so each
; pass climbs another interval and the loop never gains. The taps make left
; and right (WIDE spreads them); the wet returns to 44.1 kHz by a four-point
; midpoint and is mixed with the dry track (MIX). FRZE holds the tail: the
; input and shimmer muted, the decay a hair under 1, the damping open.
; Every line lives in one ring of {R.N} Y words at the FX2 slot's base,
; modulus $3dfd (it stops at +$3DFD, so Sidechain Compressor's key window
; stays free), walked by r5 with deltas a full call computes; r1 reads the
; heads. On an FX1-sized slot (base under $4000) the frames pass dry. The first
; {R.NCH} calls clear the ring, {R.CLEAR} words each, the frames passing dry;
; after the input and the wet have rested, every call clears a chunk again and
; returns until the input comes back.
;
; Knobs (value<<16): SIZE r6+0, DCY r6+1, SHIM r6+2, TONE r6+3, PDLY r6+4,
; MIX r6+5; INTV slot 6 (r6+$c bits 16-23, 0-7), MOD slot 7 (bits 8-15), LOW
; slot 8 (r6+$d 16-23), GLIT slot 9, WIDE slot 10 (r6+$e 16-23), FRZE slot 11.
;
; State: X:(r7+$00..${R.NX - 1:02x}), named in reference.py (init clears it all).
; Every product is the signed mpy/mac x0,y1 form; labels are sm and two
; characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES"""


def build():
    A.lines = HEADER.splitlines()
    # ---- init
    A("init:", "clr a", "move r7,r5", "move #>$ffffff,m5", f"do #${R.NX:x},>smi0", "move a,x:(r5)+", "smi0:", "nop",
      "move x:>$213,r4", "move #>$ffffff,m4", "nop", "move x:(r4),x0", f"move x0,{S('BASE')}", "move x0,a",
      "move #>$4000,x0", "sub x0,a", "clr b", "move #>$1,x0", "tst a", "tpl x0,b", f"move b,{S('LIVE')}", "rts")
    # ---- proc
    A("proc:", f"move {S('LIVE')},a", "tst a", "beq smzz", f"move {S('DONE')},a", "tst a", "bne smp1", "bsr smcl",
      "bra smzz", "smp1:")
    A.c("quiet: a call whose input is silent clears a chunk and returns; input brings it back with a full call")
    A(f"move {S('QUIET')},a", "tst a", "beq smp3", "move #>$ffffff,m4", "move r0,r4", "clr a", "do n7,>smq1",
      "move x:(r4)+,x0", "or x0,a", "move x:(r4)+,x0", "or x0,a", "smq1:", "nop", "tst a", "bne smq2", "bsr smcl",
      "bra smzz", "smq2:", "clr a", f"move a,{S('QUIET')}", f"move a,{S('SILI')}", f"move a,{S('SILT')}",
      "move #>16,x0", f"move x0,{S('SINCE')}", "smp3:")
    A.c("the first call after the clear: the pointer at the pre-delay's write")
    A(f"move {S('SEED')},a", "tst a", "bne smp4", f"move {S('BASE')},a", f"add #>{h(R.SEG['PD'])},a",
      f"move a1,{S('R5S')}", "smp4:")
    A.c("a full call (16 frames since the last, or the first) computes the knobs; a light one holds the runs")
    A("clr b", "move #>$1,y0", f"move {S('SINCE')},a", "move n7,x0", "add x0,a", "move #>16,x1", "cmp x1,a",
      "tge y0,b", f"move a1,{S('SINCE')}", f"move {S('SEED')},a", "tst a", "teq y0,b", f"move b1,{S('FULL')}", "tst b",
      "beq smlt", "clr a", f"move a,{S('SINCE')}", "bsr smpa", "bra smlp", "smlt:", "clr a", f"move a,{S('DST')}",
      f"move a,{S('WST')}", "smlp:")
    A(f"move {S('R5S')},r5", "move #>$3dfd,m5", "move #>$3dfd,m1", "do n7,>smsl")
    # ---- every sample: the frame, the call's input OR'd, the mono sum's low-pass (y0 keeps the old state)
    A("move x:(r0)+,x1", "move x:(r0)-,y0", f"move {S('ORW')},a", "or x1,a", "or y0,a", f"move a1,{S('ORW')}",
      "move x1,a", "add y0,a", "asr a", "move a,x1", f"move {S('LPI')},y0", "move x1,b", "move y0,a", "sub a,b",
      "move b,x0", f"move #>{h(R.KI)},y1", "mac x0,y1,a", f"move a,{S('LPI')}", f"move {S('PH')},b", "tst b",
      "bne smpb", "smha:")
    # ---- phase A
    A.c("phase A: half rate, the DC blocker, the pre-delay, the shimmer, four diffusers")
    A("add y0,a", "asr a", "move a,x1", f"move {S('DCS')},a", "move x1,b", "sub a,b", "move b,x0")
    wide("DCS", R.KDC, load=False)
    load_n5(delta(idx("PDw")))
    A("move x0,y:(r5)+n5")
    load_n5(delta(idx("PDr")))
    A("move y:(r5)+n5,x0", f"move {S('IG')},y1", "mpy x0,y1,a")
    accs = ("a", "b")
    for k, (ln, g) in enumerate(R.INAP):
        r = idx(f"A{k + 1}r")
        allpass(accs[k % 2], accs[1 - k % 2], delta(r), g, delta(r + 1))
    A(f"move a,{S('U')}")
    A.c("the left half: the right's end x the decay, the modulated allpass, delay 1, damping, DC, decay, allpass 2")
    load_n5(delta(idx("D2Rr")))
    A("move y:(r5)+n5,x0", f"move {S('G')},y1", f"move {S('U')},a", "mac x0,y1,a", "move y:(r5)+,y0")
    load_n5(delta(idx("MLr1")))
    A("move y:(r5)+n5,b", "sub y0,b", "move b,x0", f"move {S('FL')},y1", "mpy x0,y1,b", "add y0,b", "move b,x0",
      f"move #>{h(R.GM)},y1", "mac -x0,y1,a")
    load_n5(delta(idx("MLw")))
    A("move a,y:(r5)+n5", "tfr x0,b", "move a,x0", "mac x0,y1,b")
    load_n5(delta(idx("D1Lw")))
    A("move b,y:(r5)+n5")
    load_n5(delta(idx("D1Lr")))
    A("move y:(r5)+n5,x1")
    onepole("LPL", "x1", "KD")
    A("move a,x1", f"move {S('DCL')},a", "move x1,b", "sub a,b", "move b,x0")
    wide("DCL", R.KDC2, load=False)
    A(f"move {S('G')},y1", "mpy x0,y1,a")
    r = idx("A2Lr")
    allpass("a", "b", delta(r), R.GA2, delta(r + 1))
    A("move b,y:(r5)")
    A.c("voice 1, from the pointer at delay 2 left's write")
    voice("P1", "INC1", R.KV1)
    A(f"move b,{S('V1')}", f"move {S('H2L')},x0", f"move x0,{S('OL')}", f"move {S('H2R')},x0", f"move x0,{S('OR')}",
      "move #>$1,x0", f"move x0,{S('PH')}", "bra smta")
    # ---- phase B
    A("smpb:")
    A.c("phase B: the right half, from delay 2 left's write")
    A("clr b", f"move b,{S('PH')}")
    load_n5(delta(R.B_FIRST))
    A("move (r5)+n5")
    load_n5(delta(idx("D2Lr")))
    A.c("the left's end: low-passed for the shifter's line; crossed over as end + SHIM (shimmer - end), x the decay")
    A("move y:(r5)+n5,x1")
    onepole("PLP", "x1", R.KP)
    A(f"move {S('S')},a", "sub x1,a", "move a,x0", f"move {S('SHIM')},y1", "move x1,a", "mac x0,y1,a", "move a,x0",
      f"move {S('G')},y1", f"move {S('U')},a", "mac x0,y1,a", "move y:(r5)+,y0")
    load_n5(delta(idx("MRr1")))
    A("move y:(r5)+n5,b", "sub y0,b", "move b,x0", f"move {S('FR')},y1", "mpy x0,y1,b", "add y0,b", "move b,x0",
      f"move #>{h(R.GM)},y1", "mac -x0,y1,a")
    load_n5(delta(idx("MRw")))
    A("move a,y:(r5)+n5", "tfr x0,b", "move a,x0", "mac x0,y1,b")
    load_n5(delta(idx("D1Rw")))
    A("move b,y:(r5)+n5")
    load_n5(delta(idx("D1Rr")))
    A("move y:(r5)+n5,x1")
    onepole("LPR", "x1", "KD")
    A("move a,x0", f"move {S('G')},y1", "mpy x0,y1,a")
    r = idx("A2Rr")
    allpass("a", "b", delta(r), R.GA2, delta(r + 1))
    load_n5(delta(idx("D2Rw")))
    A("move b,y:(r5)+n5")
    A.c("the taps: left from the right half (a), right from the left (b)")
    for k in range(8):
        acc = "a" if k < 4 else "b"
        load_n5(delta(idx(f"T{k + 1}")))
        if k % 4 == 0:
            A(f"move y:(r5)+n5,{acc}")
        else:
            A("move y:(r5)+n5,x0", ("add" if R.TAPSIGN[k % 4] > 0 else "sub") + f" x0,{acc}")
    A.c("a half each, then mid and side, WIDE; the peak; the outputs: this sample half way between the last two ticks")
    A.c("(9 (h2 + h1) - (h3 + new)) / 16, a four-point midpoint; phase A's sample the tick itself")
    A("asr a", "asr b", "move a,x1", "move b,y0", "move x1,b", "sub y0,b", "asr b", "move x1,a", "add y0,a",
      "asr a", "move b,x0", "move a,x1", f"move {S('W')},y1", "mac x0,y1,a", "move x1,b", "mac -x0,y1,b", "move a,x0",
      "move b,y0", "abs a", "abs b", "max a,b", f"move {S('PK')},y1", "cmp y1,b", "tlt y1,b", f"move b,{S('PK')}",
      )
    for yw, h1, h2, h3, o in (("x0", "HL", "H2L", "H3L", "OL"), ("y0", "HR", "H2R", "H3R", "OR")):
        A(f"move {S(h2)},a", f"move {S(h1)},x1", "add x1,a", "asr a", f"move {S(h3)},b", f"add {yw},b", "asr b",
          "sub a,b", "asr #3,b,b", "sub b,a", f"move a,{S(o)}", f"move {S(h2)},x1", f"move x1,{S(h3)}",
          f"move {S(h1)},x1", f"move x1,{S(h2)}", f"move {yw},{S(h1)}")
    A.c("the shifter's input (the left's end, low-passed) into its line; then the next tick's pre-delay write")
    load_n5(("imm", R.WRAP))
    A(f"move {S('PLP')},x0", "move x0,y:(r5)+n5")
    A.c("voice 2, from the pointer at the next tick's pre-delay write; the shimmer, high-passed by LOW")
    voice("P2", "INC2", R.KV2)
    A("move b,x0", f"move {S('VG2')},y1", "mpy x0,y1,a", f"move {S('V1')},x0", f"move {S('VG1')},y1",
      "mac x0,y1,a", f"move {S('HP')},x0", "sub x0,a", "move a,x1", f"move {S('HP')},a", "move x1,x0")
    wide("HP", "KH", load=False)
    A(f"move x1,{S('S')}")
    # ---- every sample: the runs, the mix
    A("smta:")
    A(f"move {S('DRY')},a", f"move {S('DST')},x0", "add x0,a", f"move a,{S('DRY')}", f"move {S('WET')},a",
      f"move {S('WST')},x0", "add x0,a", f"move a,{S('WET')}")
    for o in ("OL", "OR"):
        A(f"move {S(o)},x0", f"move {S('WET')},y1", "mpy x0,y1,a", "move x:(r0),x0", f"move {S('DRY')},y1", "mac x0,y1,a",
          "move a,x:(r0)+")
    A("smsl:", "nop", f"move r5,{S('R5S')}")
    # ---- the silence watch
    A.c("the silence watch: frames since the input and since the wet passed QTHR; quiet once both rest (not FRZE)")
    A("move n7,x0", f"move #>{h(R.CAP)},x1", "move #>0,y0", f"move {S('SILI')},a", "add x0,a", "cmp x1,a", "tgt x1,a",
      f"move {S('ORW')},b", "tst b", "tne y0,a", f"move a1,{S('SILI')}", f"move {S('SILT')},a", "add x0,a",
      "cmp x1,a", "tgt x1,a", f"move {S('PK')},b", f"cmp #>{h(R.QTHR)},b", "tge y0,a", f"move a1,{S('SILT')}",
      "clr b", f"move b,{S('ORW')}", f"move b,{S('PK')}", f"move {S('FRZ')},b", "tst b", "bne smzz",
      f"move {S('SILI')},a", f"cmp #>{h(R.INH)},a", "blt smzz", f"move {S('SILT')},a", f"cmp #>{h(R.TH)},a",
      "blt smzz", "move #>$1,x0", f"move x0,{S('QUIET')}", "clr a", "move #>$ffffff,m4", "move r7,r4",
      f"move #>{h(R.TICK0)},n4", "move (r4)+n4", f"do #{R.TICKN},>smq8", "move a,x:(r4)+", "smq8:", "nop")
    A.c("Back to linear addressing, as the code after us expects.")
    A("smzz:", "move #>$ffffff,m1", "move #>$ffffff,m5", "rts")
    # ---- the ring's clear: a chunk of CLEAR words (the last overlaps the one before)
    A("")
    A.c("Clears the chunk at CLK and steps it; the last chunk sets DONE.")
    A("smcl:", f"move {S('CLK')},a", "asl #8,a,a", f"move #>{h(R.N - R.CLEAR)},x0", "cmp x0,a", "tgt x0,a",
      f"move {S('BASE')},x0", "add x0,a", "move a1,r4", "move #>$ffffff,m4", "clr a", f"do #{R.CLEAR},>smc1",
      "move a,y:(r4)+", "smc1:", "nop", f"move {S('CLK')},a", "move #>$1,x0", "add x0,a", f"move #>{h(R.NCH)},x0",
      "cmp x0,a", "blt smc2", "clr a", "move #>$1,x0", f"move x0,{S('DONE')}", "smc2:", f"move a1,{S('CLK')}", "rts")
    # ---- the full call's knobs
    A("")
    A.c("A full call: every knob to its target, the glides, the window, the modulation and the ring's deltas.")
    A("smpa:")
    knob(0xe, low=True)
    A("clr b", "move #>$1,y0", f"cmp #>{h(R.FRZE_ON << 16)},a", "tge y0,b", f"move b1,{S('FRZ')}")
    A.c("SIZE: at most SSTEP a call")
    knob(0)
    A(f"move #>{h(R.S1)},y1", "mpy x0,y1,a", f"add #>{h(R.S0)},a", "move a,x1", f"move {S('SZ')},y0", "move x1,a",
      "sub y0,a", f"move #>{h(R.SSTEP)},x0", "cmp x0,a", "tgt x0,a", f"move #>{h(-R.SSTEP)},x0", "cmp x0,a",
      "tlt x0,a", "add y0,a")
    snap()
    A(f"move a1,{S('SZ')}")
    A.c("DCY: the decay gain GMAX - GSPAN (1 - DCY)^2; FRZE: GFRZ")
    knob(1)
    A("move #>$7fffff,a", "sub x0,a", "move a,x0", "move x0,y1", "mpy x0,y1,a", "move a,x0", f"move #>{h(R.GSPAN)},y1",
      "mpy x0,y1,b", f"move #>{h(R.GMAX)},a", "sub b,a", f"move #>{h(R.GFRZ)},y0")
    frz_to("y0")
    A("move a,x1")
    glide("G", 4)
    A.c("TONE: the damping; FRZE opens it")
    knob(3)
    square_curve(R.KDSPAN, R.KD0)
    A("move #>$7fffff,y0")
    frz_to("y0")
    A("move a,x1")
    glide("KD", 3)
    A.c("PDLY: a tick a call toward PDLY x PDK / 128")
    knob(4)
    A(f"move #>{h(R.PDK)},y1", "mpy x0,y1,a", "move a1,x1", f"move {S('PD')},y0", "move x1,a", "sub y0,a",
      "move #>$1,x0", "cmp x0,a", "tgt x0,a", "move #>$ffffff,x0", "cmp x0,a", "tlt x0,a", "add y0,a")
    snap()
    A(f"move a1,{S('PD')}")
    A.c("LOW, WIDE, MOD (FRZE stills it)")
    knob(0xd)
    square_curve(R.KHSPAN, R.KH0)
    A("move a,x1")
    glide("KH", 3)
    knob(0xe)
    A("move a1,x1")
    glide("W", 3)
    knob(0xc, low=True)
    A(f"move #>{h(R.MODK)},y1", "mpy x0,y1,a", "move a1,x1", "move x1,a", "move #>0,y0")
    frz_to("y0")
    A("move a1,x1")
    glide("DEP", 4)
    A.c("FRZE: the input fades out (in) an eighth a call")
    A(f"move {S('IG')},a", f"move {S('FRZ')},b", "tst b", "beq smg1", f"move #>{h(R.IGS)},x0", "sub x0,a",
      "move #>0,x0", "tst a", "tlt x0,a", "move #>0,x1", "bra smg2", "smg1:", f"move #>{h(R.IGS)},x0", "add x0,a",
      "move #>$7fffff,x0", "cmp x0,a", "tgt x0,a", "move #>$7fffff,x1", "smg2:")
    snap()
    A(f"move a1,{S('IG')}")
    A.c("INTV (at most 7): each voice's (1 - ratio) / 4 and its gain")
    A("move x:(r6+$c),a", "and #>$7f0000,a", "move #>$070000,x0", "cmp x0,a", "tgt x0,a")
    for k in range(8):
        A(f"move #>{h(k << 16)},x0", "cmp x0,a", f"beq smv{k}")
    for k, (c1, c2, g1, g2) in enumerate(R.INTERVALS):
        A(f"smv{k}:", f"move #>{h(c1)},x0", f"move x0,{S('C1')}", f"move #>{h(c2)},x0", f"move x0,{S('C2')}",
          f"move #>{h(g1)},x1", f"move #>{h(g2)},y0")
        if k < 7:
            A("bra smv9")
    A("smv9:")
    glide("VG1", 3)
    A("move y0,x1")
    glide("VG2", 3)
    A.c("GLIT: the window; a change fades the shimmer out, swaps the window (and 2^31 / L), fades it back in")
    knob(0xd, low=True)
    A(f"move #>{h(R.LSTEP * 128)},y1", "mpy x0,y1,a", "move a1,x0", f"move #>{h(R.LMAX)},a", "sub x0,a", "move a1,x1",
      f"move {S('SEED')},b", "tst b", "bne sml1", f"move x1,{S('LCUR')}", "bsr smdv", "move #>$7fffff,x0",
      f"move x0,{S('GF')}", "bra sml9", "sml1:", f"move {S('LCUR')},a", "cmp x1,a", "beq sml3", f"move {S('GF')},a",
      f"move #>{h(R.GFS)},x0", "sub x0,a", "move #>0,x0", "tst a", "tlt x0,a", f"move a1,{S('GF')}", "tst a",
      "bne sml9", f"move x1,{S('LCUR')}", "bsr smdv", "bra sml9", "sml3:", f"move {S('GF')},a",
      f"move #>{h(R.GFS)},x0", "add x0,a", "move #>$7fffff,x0", "cmp x0,a", "tgt x0,a", f"move a1,{S('GF')}", "sml9:")
    A.c("each voice's phase step: (1 - ratio) x 2^23 / L, rounded (c x 2^31 / L / 2^29, half added)")
    for c, inc in (("C1", "INC1"), ("C2", "INC2")):
        A(f"move {S(c)},x0", f"move {S('LINV')},y1", "mpy x0,y1,a", "move #>$4000,x0", "move #>$4000,y1",
          "mac x0,y1,a", "asr #6,a,a", f"move a1,{S(inc)}")
    A.c("SHIM x the grain's fade (FRZE mutes it)")
    knob(2)
    A(f"move #>{h(R.SHMAX)},y1", "mpy x0,y1,a", "move a,x0", f"move {S('GF')},y1", "mpy x0,y1,a", "move #>0,y0")
    frz_to("y0")
    A("move a,x1")
    glide("SHIM", 3)
    A.c("MIX: the dry whole to 64, the wet whole from 64 (x WG); the runs' steps a sample")
    A("move x:(r6+$5),a", "and #>$7f0000,a", "move #>$7f0000,x0", "cmp x0,a", "move #>$7fffff,y0", "tge y0,a",
      "move a1,x0", "move #>$7fffff,a", "sub x0,a", "asl a", "move a,x1", "move x0,a", "asl a", "move a,x0",
      f"move #>{h(R.WG)},y1", "mpy x0,y1,a", "move a,y0", f"move {S('SEED')},b", "tst b", "bne smx1",
      f"move x1,{S('DRY')}", f"move y0,{S('WET')}", "smx1:", f"move {S('DRY')},x0", "move x1,a", "sub x0,a",
      "asr #4,a,a", f"move a,{S('DST')}", f"move {S('WET')},x0", "move y0,a", "sub x0,a", "asr #4,a,a",
      f"move a,{S('WST')}")
    A.c("the tank's modulation: a sine for each half, a quarter apart")
    A(f"move {S('LFO')},a", f"add #>{h(R.LFOR)},a", "and #>$7fffff,a", f"move a1,{S('LFO')}", "bsr smsn",
      f"move x0,{S('SNL')}", f"move {S('LFO')},a", f"add #>{h(R.QUARTER)},a", "bsr smsn", f"move x0,{S('SNR')}")
    A.c("the ring's deltas, in the ticks' order: y0 the last access's variable, x1 the next one's")
    have = None
    for j in range(len(R.ACCESS) - 1):
        var = R.ACCESS[j + 1][2]
        if var is not None and var != have:
            if var == "pd":
                A(f"move {S('PD')},x1")
            elif var in R.MODLINES:
                sn, fr = ("SNL", "FL") if var == "iL" else ("SNR", "FR")
                A(f"move {S('SZ')},x0", f"move #>{h(R.MODLINES[var] << 12)},y1", "mpy x0,y1,b", f"add #>{h(R.MODC)},b",
                  f"move {S('DEP')},x0", f"move {S(sn)},y1", "mpy x0,y1,a", "move a1,x1", "add x1,b", "move b1,x1",
                  "move x1,a", "asr #12,a,a", "move a1,x1", "move a0,b", "lsr b", f"move {S('FRZ')},a", "tst a",
                  "move #>0,x0", "tne x0,b", f"move b1,{S(fr)}")
            else:
                A(f"move {S('SZ')},x0", f"move #>{h(R.LENGTHS[var])},y1", "mpy x0,y1,a", "move a1,x1")
        if j in R.DSLOT:
            a, b = R.ACCESS[j], R.ACCESS[j + 1]
            c = (R.SEG[b[1]] + b[3]) - (R.SEG[a[1]] + a[3])
            A("move x1,a" if var is not None else f"move #>{h(c)},a")
            if a[2] is not None:
                A("sub y0,a")
            if var is not None and c:
                A(f"add #>{h(c)},a")
            A(f"move a1,{D(j)}")
        if var is not None and var != have:
            A("move x1,y0")
        have = var
    A("move #>$1,x0", f"move x0,{S('SEED')}", "rts")
    # ---- helpers
    A("")
    A.c("2^31 / LCUR into LINV: 2^32 / (2 LCUR) by 24 divide steps (effects.md, Traps); LCUR > 256.")
    A("smdv:", f"move {S('LCUR')},x0", "move #>$100,a", "andi #$fe,ccr", "do #24,>smd1", "div x0,a", "smd1:",
      f"move a0,{S('LINV')}", "rts")
    A("")
    A.c("x0 = a sine of the phase a1 (Q23 cycles): the triangle t, then 1.5 t - 0.5 t^3 (a, b, x1, y1 used).")
    A("smsn:", "and #>$7fffff,a", "sub #>$400000,a", "abs a", "neg a", "add #>$200000,a", "asl #2,a,a", "move a,x0",
      "move x0,y1", "mpy x0,y1,a", "move a,y1", "mpy x0,y1,a", "move a,x1", "tfr x0,b", "move #>$400000,y1",
      "mac x0,y1,b", "move x1,x0", "mac -x0,y1,b", "move b,x0", "rts")
    return A.text()


if __name__ == "__main__":
    (HERE / "engine.asm").write_text(build())
    print(f"engine.asm: {len(A.lines)} lines")
