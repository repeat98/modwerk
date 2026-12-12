#!/usr/bin/env python3
"""Writes engine.asm from reference.py's constants, so the two can't drift: python3 -B gen_engine.py (in this folder).

engine.asm is what ships and what verify.py holds bit for bit to reference.py; this script only writes it.
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference as R  # noqa: E402


def h(v):
    return "$%06x" % (v & 0xffffff)


def X(off):
    return "x:(r7+$%02x)" % off


_n = [0]


def label():
    _n[0] += 1
    return "db%02d" % _n[0]


def lines(*ls):
    return "".join("        " + l + "\n" if not l.endswith(":") else l + "\n" for l in ls)


def knob(word, mask, shift8=False):
    """a1 = the knob word masked (and shifted up by 8 for an odd page-2 slot), into x0."""
    out = lines(f"move    x:(r6+${word:x}),a", f"and     #>{h(mask)},a")
    if shift8:
        out += lines("asl     #8,a,a")
    return out + lines("move    a1,x0")


def sq_x0():
    """x0 = lim(x0 * x0)."""
    return lines("move    x0,y1", "mpy     x0,y1,a", "move    a,x0")


def sweep_k(p, dst):
    """dst = lim(k0 + d t^n), t in x0, from a sweep()."""
    out = lines("move    x0,y1", "mpy     x0,y1,a", "move    a,x1")
    if p[2] == 3:
        out += lines("move    x1,y1", "mpy     x0,y1,a", "move    a,x1")
    return out + lines("move    x1,x0", f"move    #>{h(p[1])},y1", "mpy     x0,y1,a", f"move    #>{h(p[0])},y0", "add     y0,a",
                       f"move    a,{dst}")


def curve():
    """a = c + W (c - c^3), c = the limited value of a (x0 and x1 hold c; b is clobbered)."""
    return lines("move    a,x0", "move    x0,x1", "move    x0,y1", "mpy     x0,y1,b", "move    b,y1", "mpy     x0,y1,b",
                 "move    x1,a", "sub     b,a", "move    a,y1", f"move    {X(R.W)},x0", "mpy     x0,y1,b", "move    x1,a",
                 "add     b,a")


def run(r, tgt_reg="x0"):
    """Seed run r with the target on the first call; its step a sample, a 16th of the way."""
    skip = label()
    return lines(f"move    {X(0x38)},b", "tst     b", f"bne     {skip}", f"move    {tgt_reg},{X(r)}", f"{skip}:",
                 f"move    {tgt_reg},a", f"move    {X(r)},y0", "sub     y0,a", "asr     #4,a,a", f"move    a,{X(r + 1)}")


def op48(o, inp, k):
    """The 48-bit one-pole at r5+o/o+1: s += k (inp - s); b1 = the new s."""
    return lines(f"move    x:(r5+${o:x}),b", f"move    x:(r5+${o + 1:x}),b0", f"move    {inp},a", f"move    x:(r5+${o:x}),y0",
                 "sub     y0,a", "move    a,x0", f"move    {k},y1", "mac     x0,y1,b", f"move    b1,x:(r5+${o:x})",
                 f"move    b0,x:(r5+${o + 1:x})")


def op24(o, inp, k):
    """The 24-bit one-pole at r5+o; b1 = the new s."""
    return lines(f"move    {inp},a", f"move    x:(r5+${o:x}),y0", "sub     y0,a", "move    a,x0", f"move    {k},y1",
                 "move    y0,b", "mac     x0,y1,b", f"move    b1,x:(r5+${o:x})")


def channel(name, two):
    """One channel: in x:(r0), state block at r5; out in a. Straight-line, one rts."""
    s = f"; One channel, {'two stages (SAW, METAL)' if two else 'one stage (CRNCH, TUBE)'}: in x:(r0), state at r5, out in a.\n{name}:\n"
    s += "; the call's peak (halved), the dry, half scale\n"
    s += lines("move    x:(r0),a", "move    a,x:(r5+$b)", "asr     #1,a,a", "move    a1,x1", "abs     a", f"move    {X(0x3a)},x0",
               "cmp     x0,a", "tlt     x0,a", f"move    a1,{X(0x3a)}")
    s += "; TIGHT: hp = h - lp(h)\n" + op48(0, "x1", X(0x30)) + lines("move    x1,a", "move    b1,y0", "sub     y0,a", "move    a,x1")
    s += "; the pre-emphasis band: hp + 8 PB (lp_hi(hp) - lp_lo(hp))\n"
    s += op24(4, "x1", X(R.KPH)) + lines(f"move    b1,{X(0x4d)}") + op24(2, "x1", X(R.KPL))
    s += lines(f"move    {X(0x4d)},a", "move    b1,y0", "sub     y0,a", "move    a,x0", f"move    {X(R.PB)},y1",
               "mpy     x0,y1,a", "asl     #3,a,a", "move    x1,y0", "add     y0,a", "move    a,x0")
    s += "; band-limited into the clipper (narrower as GAIN rises), then the drive (x512)\n"
    s += lines("move    x0,x1") + op24(0xc, "x1", X(0x2e)) + lines("move    b1,x0")
    s += lines(f"move    {X(0x20)},y1", "mpy     x0,y1,a", "asl     #9,a,a")
    if two:
        s += "; stage 1 (the curve), halved; stage 2 at G2 x512, a hard clip, quarter scale\n" + curve() + lines(
            "asr     #1,a,a", "move    a,x0", f"move    {X(R.G2)},y1", "mpy     x0,y1,a", "asl     #9,a,a", "move    a,x0", "move    x0,a",
            "asr     #2,a,a", "move    a,x1")
    else:
        s += "; the bias, one stage less the curve of the bias (silence in, silence out), quarter scale\n"
        s += lines(f"move    {X(0x34)},y0", "add     y0,a") + curve()
        s += lines(f"move    {X(0x35)},y0", "sub     y0,a", "asr     #2,a,a", "move    a,x1")
    s += "; the EQ: low (below the low split), mid (between), high (above), at their gains (/4), x16\n"
    s += op24(7, "x1", X(0x32)) + lines(f"move    b1,{X(0x4d)}") + op24(5, "x1", X(0x31))
    s += lines("move    b1,x0", f"move    {X(0x22)},y1", "mpy     x0,y1,a", f"move    {X(0x4d)},b", "sub     x0,b", "move    b,x0",
               f"move    {X(0x24)},y1", "mac     x0,y1,a", "move    x1,b", f"move    {X(0x4d)},y0", "sub     y0,b", "move    b,x0",
               f"move    {X(0x26)},y1", "mac     x0,y1,a", "asl     #4,a,a", "move    a,x1")
    cab = op24(8, "x1", X(0x33)) + lines("move    b1,x1") + op24(3, "x1", X(0x33))
    s += "; the cabinet, two poles; LEVL x8 (it may clip)\n" + cab + lines("move    b1,x0", f"move    {X(0x28)},y1", "mpy     x0,y1,a",
                                                                         "asl     #3,a,a", "move    a,x1")
    if not two:
        s += "; the DC blocker after the level, so a clip of the biased stage's output adds no DC\n"
        s += op48(9, "x1", f"#>{h(R.KD)}") + lines("move    x1,a", "move    b1,y0", "sub     y0,a", "move    a,x1")
    s += "; the gate, then MIX against the dry\n"
    s += lines("move    x1,x0", f"move    {X(0x2c)},y1", "mpy     x0,y1,a", "move    a,x0", "move    x:(r5+$b),y0", "move    x0,a",
               "sub     y0,a", "move    a,x0",
               f"move    {X(0x2a)},y1", "mpy     x0,y1,a", "add     y0,a", "rts")
    return s


def mode_tables():
    s = "; The mode's constants, from the select at $3f; $36 the mode in use; the DC blockers start clean.\ndbmd:\n"
    s += lines("clr     a", "move    a,x:(r7+$09)", "move    a,x:(r7+$0a)", "move    a,x:(r7+$19)", "move    a,x:(r7+$1a)")
    s += lines(f"move    {X(0x3f)},x0", f"move    x0,{X(0x36)}", "move    x0,a")
    ends = []
    for m in range(4):
        nxt = label() if m < 3 else None
        if m < 3:
            s += lines(f"move    #>{h(m)},y0", "cmp     y0,a", f"bne     {nxt}")
        for off, word in sorted(R.MODES[m].items()):
            s += lines(f"move    #>{h(word)},x0", f"move    x0,{X(off)}")
        s += lines("rts")
        if nxt:
            s += f"{nxt}:\n"
    return s


def main():
    src = f"""; DRIVEBOX -- an original heavy distortion for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py: edit those, not this.
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y. Four voicings of one distortion (MODE, page 2
; slot 6): CRNCH a single stage into a hard knee; SAW an upper-mid push into two stages; METAL two high-gain stages
; with a full EQ after; TUBE a biased single soft stage that SAG squashes and blooms.
; Per channel: half-scale input, TIGHT's 48-bit high-pass, the pre-emphasis band (two one-poles, their difference x8
; PB added back), the drive (x512) and the bias, the curve c + W (c - c^3) once (less the curve of the bias, so
; silence in is exact silence out) or twice (G2 x512 between), quarter scale; the EQ split around MIDF (a 48-bit low
; one-pole and a 24-bit high one) at LOW, MID and HIGH x the mode's voicing, x8; the cabinet one-pole (PRES opens it);
; a 10 Hz 48-bit DC blocker; LEVL (x8) and the gate; MIX against the dry.
;
; Knobs, value<<16: page 1 GAIN r6+0, LOW r6+1, MID r6+2, HIGH r6+3, LEVL r6+4, MIX r6+5; page 2 MODE slot 6 (r6+$c
; bits 16-23), MIDF slot 7 (r6+$c 8-15), TIGHT slot 8 (r6+$d 16-23), GATE slot 9 (r6+$d 8-15), PRES slot 10 (r6+$e
; 16-23), SAG slot 11 (r6+$e 8-15).
; Once a call: the level follower (the last call's peak, a quarter up, a 32nd down), each knob's target and a step a
; sample a 16th of the way to it (the gate's opens in a 16th, closes a 512th); a MODE change zeroes LEVL's target for
; until its run reaches nothing, then swaps the constants (and clears the DC blockers).
;
; State (X, offsets from r7; init clears $00..$4f):
;   channel block, L at $00, R at $10: +0/+1 TIGHT's low-pass, +2 the pre band's low one-pole, +4 its high one,
;     +5 the EQ's low split, +7 its high split, +8 and +3 the cabinet's poles, +9/+a the DC blocker, +b the dry,
;     +c the band into the clipper
;   once a call: $20 the drive, $22 low, $24 mid, $26 high; runs (value, step a sample): $28 LEVL, $2a MIX, $2c the gate
;   $2e the clipper band's k, $2f the gate's hold (samples)
;   $30 TIGHT's k, $31/$32 the split's k, $33 the cabinet's k, $34 the bias, $35 its curve, $36 the mode in use,
;   $37 a change pending, $38 seeded, $39 the level follower, $3a the call's peak, $3b the gate's threshold,
;   $3c SAG, $3d PRES, $3e GATE, $3f MODE (scratch), $40-$4c and $4e the mode's constants, $4d scratch
; Nothing above $4f is touched. Every product is the signed mpy/mac x0,y1 form. Labels are db and two characters.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>dbcl
        move    a,x:(r5)+
dbcl:
        nop
        rts

proc:
        move    #>$ffffff,m5
; page 2: MODE (0-3) to $3f, SAG, PRES, GATE to $3c-$3e
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>$3,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,{X(0x3f)}
"""
    src += knob(0xe, 0x00ff00, True) + lines(f"move    x0,{X(0x3c)}")
    src += knob(0xe, 0x7f0000) + lines(f"move    x0,{X(0x3d)}")
    src += knob(0xd, 0x00ff00, True) + lines(f"move    x0,{X(0x3e)}")
    a1, a9 = "dbm1", "dbm9"
    src += "; the mode: at the first call at once; a change fades LEVL out and swaps once its run has reached nothing\n"
    src += lines(f"move    {X(0x38)},a", "tst     a", f"beq     {a1}", f"move    {X(0x37)},a", "tst     a", "beq     dbm2",
                 f"move    {X(0x28)},a", "tst     a", f"bgt     {a9}", f"bra     {a1}", "dbm2:",
                 f"move    {X(0x3f)},a", f"move    {X(0x36)},x0", "cmp     x0,a", f"beq     {a9}", "move    #>$1,x0",
                 f"move    x0,{X(0x37)}", f"bra     {a9}", f"{a1}:", "bsr     dbmd", "clr     a", f"move    a,{X(0x37)}", f"{a9}:")
    src += "; the level follower\n"
    src += lines(f"move    {X(0x3a)},a", "asl     #1,a,a", "move    a,x1", "move    x1,a", f"move    {X(0x39)},x0", "cmp     x0,a",
                 "ble     dbe1", "sub     x0,a", "asr     #2,a,a", "bra     dbe2", "dbe1:", "sub     x0,a", "asr     #5,a,a",
                 "dbe2:", "add     x0,a", f"move    a1,{X(0x39)}", "clr     a", f"move    a,{X(0x3a)}")
    src += "; TIGHT's k, the split's k (MIDF), the cabinet's k (PRES)\n"
    src += knob(0xd, 0x7f0000) + sweep_k(R.TIGHT_FIT, X(0x30))
    src += knob(0xc, 0x00ff00, True) + sweep_k(R.SPLIT_LO, X(0x31))
    src += knob(0xc, 0x00ff00, True) + sweep_k(R.SPLIT_HI, X(0x32))
    src += lines(f"move    {X(0x3d)},x0", f"move    {X(R.KCR)},y1", "mpy     x0,y1,a", f"move    {X(R.KC0)},y0", "add     y0,a",
                 f"move    a,{X(0x33)}")
    src += "; the bias: BIAS + the follower x SAG x the mode's SAG share (TUBE's); its curve\n"
    src += lines(f"move    {X(0x3c)},x0", f"move    {X(R.SB_ON)},y1", "mpy     x0,y1,a", "move    a,y1", f"move    {X(0x39)},x0",
                 "mpy     x0,y1,a", f"move    {X(R.BIAS)},y0", "add     y0,a", f"move    a,{X(0x34)}")
    src += lines(f"move    {X(0x34)},a") + curve() + lines(f"move    a,{X(0x35)}")
    src += "; the gate's threshold: GATE^2 x GATE_MAX\n"
    src += lines(f"move    {X(0x3e)},x0") + sq_x0() + lines(f"move    #>{h(R.GATE_MAX)},y1", "mpy     x0,y1,a", f"move    a,{X(0x3b)}")
    src += "; the drive: G0 + G1 GAIN, less the follower x SAG x SAG_G\n"
    src += knob(0x0, 0x7fffff) + lines(f"move    {X(R.G1)},y1", "mpy     x0,y1,a", f"move    {X(R.G0)},y0", "add     y0,a", "move    a,x1",
                                        f"move    {X(0x3c)},x0", f"move    #>{h(R.SAG_G)},y1", "mpy     x0,y1,a", "move    a,y1",
                                        f"move    {X(0x39)},x0", "mpy     x0,y1,b", "move    #>$7fffff,a", "sub     b,a", "move    a,y1",
                                        "move    x1,x0", "mpy     x0,y1,a", f"move    a,{X(0x20)}")
    src += "; LOW, MID: knob^2 x the voicing; HIGH also + PRES x PRES_H\n"
    src += knob(0x1, 0x7fffff) + sq_x0() + lines(f"move    {X(R.VL)},y1", "mpy     x0,y1,a", f"move    a,{X(0x22)}")
    src += knob(0x2, 0x7fffff) + sq_x0() + lines(f"move    {X(R.VM)},y1", "mpy     x0,y1,a", f"move    a,{X(0x24)}")
    src += knob(0x3, 0x7fffff) + sq_x0() + lines(f"move    {X(R.VH)},y1", "mpy     x0,y1,a", f"move    {X(0x3d)},x0",
                                                 f"move    #>{h(R.PRES_H)},y1", "mac     x0,y1,a", f"move    a,{X(0x26)}")
    src += "; LEVL: knob x LV, none while a mode change is pending\n"
    src += knob(0x4, 0x7fffff) + lines(f"move    #>{h(R.LV)},y1", "mpy     x0,y1,a", "move    a,x0", f"move    {X(0x37)},b",
                                                 "tst     b", "beq     dbl1", "move    #>$0,x0", "dbl1:") + run(0x28)
    src += "; MIX: 127 and above exactly full wet\n"
    src += knob(0x5, 0x7fffff) + lines("move    x0,a", "move    #>$7f0000,y0", "cmp     y0,a", "move    #>$7fffff,y1", "tge     y1,a",
                                       "move    a1,x0") + run(0x2a)
    src += "; the clipper's band: KB0 - GAIN x KBR\n"
    src += knob(0x0, 0x7fffff) + lines(f"move    #>{h(R.KBR)},y1", "mpy     x0,y1,b", f"move    #>{h(R.KB0)},a", "sub     b,a", f"move    a,{X(0x2e)}")
    src += "; the gate's hold: the follower above the threshold sets it; between half and the threshold it stays; else it counts down\n"
    src += lines(f"move    {X(0x39)},a", f"move    {X(0x3b)},y0", "cmp     y0,a", "ble     dbh1", f"move    #>{R.HOLD},x0", f"move    x0,{X(0x2f)}",
                 "bra     dbh9", "dbh1:", f"move    {X(0x2f)},b", "tst     b", "ble     dbh9", f"move    {X(0x3b)},a", "asr     #1,a,a", "move    a1,y0",
                 f"move    {X(0x39)},a", "cmp     y0,a", "bgt     dbh9", "move    n7,x0", "move    #>$0,y0", "sub     x0,b",
                 "tlt     y0,b", f"move    b1,{X(0x2f)}", "dbh9:")
    src += "; the gate: open with GATE 0 or while held; opens in a 16th, closes in a 512th\n"
    src += lines("move    #>$7fffff,x0", f"move    {X(0x3e)},a", "tst     a", "beq     dbg1", f"move    {X(0x2f)},a",
                 "tst     a", "bgt     dbg1", "move    #>$0,x0", "dbg1:", f"move    {X(0x38)},b", "tst     b",
                 "bne     dbg2", f"move    x0,{X(0x2c)}", "dbg2:", "move    x0,a", f"move    {X(0x2c)},y0", "sub     y0,a", "bgt     dbg3",
                 "asr     #5,a,a", "dbg3:", "asr     #4,a,a", f"move    a,{X(0x2d)}", "move    #>$1,x0", f"move    x0,{X(0x38)}")
    loop = lambda name, ch, end: lines(f"do      n7,>{end}") + "".join(  # noqa: E731
        lines(f"move    {X(r)},a", f"move    {X(r + 1)},x0", "add     x0,a", f"move    a,{X(r)}") for r in R.RUNS) + lines(
        "move    r7,r5", f"bsr     {ch}", "move    a,x:(r0)+", "lua     (r7+$10),r5", f"bsr     {ch}", "move    a,x:(r0)+", f"{end}:",
        "nop", "rts")
    src += "; the samples: the runs step, then each channel; one stage or two by the mode\n"
    src += lines(f"move    {X(R.G2)},a", "tst     a", "bne     dbtw") + loop("one", "dbch", "dbon")
    src += "dbtw:\n" + loop("two", "dbct", "dbtt") + "\n"
    src += mode_tables() + "\n" + channel("dbch", False) + "\n" + channel("dbct", True)
    src += "; The end of the code (perf.py measures the channel routines up to here).\ndbzz:\n        nop\n"
    pathlib.Path(__file__).with_name("engine.asm").write_text(src)
    print("wrote engine.asm,", len(src.splitlines()), "lines")


if __name__ == "__main__":
    main()
