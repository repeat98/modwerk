#!/usr/bin/env python3
"""Writes engine.asm from reference.py's constants: python3 -B gen_engine.py. verify.py holds the result to the
model bit for bit; edit this file, not engine.asm."""
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402


def h(v):
    return "$%06x" % (v & 0xffffff)


def X(off):
    return "x:(r7+$%02x)" % off


def L(*ins):
    return "".join("        " + i + "\n" for i in ins)


def knob(off, mask, dst):
    """A parameter word, masked, into dst (moved from a1, so a2 never matters)."""
    return L(f"move    x:(r6+${off:x}),a", f"and     #>{h(mask)},a", f"move    a1,{dst}")


def knob_low(off, dst):
    """A page-2 word's odd slot, bits 8-15, as value << 16."""
    return L(f"move    x:(r6+${off:x}),a", "and     #>$00ff00,a", "asl     #8,a,a", f"move    a1,{dst}")


HEADER = f"""; PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes, at half scale, into a stereo ring in the FX2 slot's buffer
; (frames of L and R, {R.N} of them, then a guard frame); on an FX1-sized slot (base
; under $4000) the frames pass dry. Each of two voices reads the ring with two
; heads half a window apart: the voice's phase p moves (1 - ratio) / L a
; sample, a head reads at a delay of {R.DMIN} + p L samples (linearly
; interpolated), and the heads crossfade by S (triangle - 1/2) + 1/2, limited,
; so one head plays alone except near its wrap. MODE sets L and S: SMTH
; 2048/8, TIGHT 1024/8, GRIT 512/64 (a hard switch).
; The ratio is 2^x, x = (PTCH or INTV) + FINE +- DTUN in octaves, from a
; 4th-order polynomial once a call; the phase step glides to it at GLID's
; rate. Voice 2 is scaled by VOC2; WIDE turns voice 1 left and voice 2 right.
; The wet sum passes TONE's one-pole low-pass, is fed back into the ring at
; FDBK (at most 0.85) and blended with the dry track by MIX (127 wet alone).
; A MODE change fades the wet out, swaps the window once nearly silent, and
; fades it back. A call after a silent one whose wet stayed faint clears the
; feedback and TONE's states, so a tail ends in exact silence.
;
; Knobs (value<<16): PTCH r6+0 (0-24: -12..+12), FINE r6+1, INTV r6+2 (0-24),
; VOC2 r6+3, FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7
; (bits 8-15), WIDE slot 8 (r6+$d bits 16-23), GLID slot 9 (bits 8-15), DTUN
; slot 10 (r6+$e bits 16-23).
;
; State (X, offsets from r7; init clears $00..$37): see reference.py. Every
; product is the signed mpy/mac x0,y1 form; labels are pb and two characters.
; CYCLES_FORWARD_BRANCHES
"""


def init():
    s = "init:\n" + L("clr     a", "move    r7,r5", "move    #>$ffffff,m5", "do      #$38,>pbi0", "move    a,x:(r5)+")
    s += "pbi0:\n" + L("nop", "move    x:>$213,r4", "move    #>$ffffff,m4", "nop", "move    x:(r4),x0",
                      f"move    x0,{X(0x00)}", "move    x0,a", "move    #>$4000,x0", "sub     x0,a", "clr     b",
                      "move    #>$1,x0", "tst     a", "tpl     x0,b", f"move    b,{X(0x01)}", f"move    {X(0x00)},a",
                      f"move    #>{R.GUARD},x0", "add     x0,a", f"move    a1,{X(0x36)}", "move    #>$2,x0", "add     x0,a",
                      f"move    a1,{X(0x37)}", "tst     b", "beq     pbi2",
                      f"move    {X(0x00)},r4", "clr     a", f"move    #>{R.R},x0", "do      x0,>pbi1", "move    a,y:(r4)+")
    s += "pbi1:\n" + L("nop")
    s += "pbi2:\n" + L("rts")
    return s


def mode_logic():
    s = "; MODE: at once on the first call; a change fades the wet out and swaps once it is nearly silent\n"
    s += L("move    x:(r6+$c),a", "and     #>$7f0000,a", "move    #>$020000,x0", "cmp     x0,a", "tgt     x0,a",
           f"move    a1,{X(0x27)}", f"move    {X(0x22)},a", "tst     a", "bne     pbm1", "bsr     pbmd", "clr     a",
           f"move    a,{X(0x21)}", "bra     pbm9")
    s += "pbm1:\n" + L(f"move    {X(0x21)},a", "tst     a", "beq     pbm2", f"move    {X(0x11)},a", "move    #>$001000,x0",
                      "cmp     x0,a", "bge     pbm9", "bsr     pbmd", "clr     a", f"move    a,{X(0x21)}", "bra     pbm9")
    s += "pbm2:\n" + L(f"move    {X(0x27)},a", f"move    {X(0x20)},x0", "cmp     x0,a", "beq     pbm9", "move    #>$1,x0",
                      f"move    x0,{X(0x21)}")
    s += "pbm9:\n"
    return s


def pitch():
    s = "; Each voice's pitch in units of 2400 cents (x / 2) and its phase step's target\n"
    s += knob(0x1, 0x7fffff, "x0") + L("move    #>$400000,a", "move    x0,b", "sub     a,b", "move    b,x0",
                                         f"move    #>{h(R.K_FINE)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1a)}")
    s += knob(0xe, 0x7f0000, "x0") + L(f"move    #>{h(R.K_DTUN)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1b)}")
    for kslot, sign, dst in ((0x0, "add", 0x23), (0x2, "sub", 0x24)):
        s += knob(kslot, 0x7fffff, "x0") + L(f"move    #>{h(R.K_SEMI)},y1", "mpy     x0,y1,a", "asl     #3,a,a",
                                              "move    #>$400000,x0", "sub     x0,a", f"move    {X(0x1a)},x0", "add     x0,a",
                                              f"move    {X(0x1b)},x0", f"{sign}     x0,a", "move    a,x1", "bsr     pbsw",
                                              f"move    a,{X(dst)}")
    s += "; GLID: (1 - t)^3 a call, at least 1/4096\n"
    s += knob_low(0xd, "x0") + L("move    #>$7fffff,a", "sub     x0,a", "move    a,x0", "move    x0,y1", "mpy     x0,y1,a",
                                 "move    a,y1", "mpy     x0,y1,a", f"move    #>{h(R.GMIN)},x0", "cmp     x0,a", "tlt     x0,a",
                                 f"move    a,{X(0x25)}")
    return s


def quiet_and_targets():
    s = "; quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared\n"
    s += L("clr     b", f"move    {X(0x18)},a", "tst     a", "bne     pbq1", f"move    {X(0x19)},a", f"move    #>{h(R.QUIET)},x0",
           "cmp     x0,a", "bge     pbq1", "move    #>$1,b")
    s += "pbq1:\n" + L(f"move    b1,{X(0x26)}", "clr     a", f"move    a,{X(0x18)}", f"move    a,{X(0x19)}", "tst     b",
                      "beq     pbq2", f"move    a,{X(0x0d)}", f"move    a,{X(0x0e)}")
    s += "pbq2:\n"
    s += "; FDBK x 0.85, none when quiet; TONE's k = k0 + kd t^2; WIDE's gains\n"
    s += knob(0x4, 0x7fffff, "x0") + L(f"move    #>{h(R.FB_MAX)},y1", "mpy     x0,y1,a", f"move    {X(0x26)},b", "tst     b",
                                         "move    #>0,y0", "tne     y0,a", f"move    a,{X(0x15)}")
    s += knob_low(0xc, "x0") + L("move    x0,y1", "mpy     x0,y1,a", "move    a,x0", f"move    #>{h(R.TONE_KD)},y1",
                                 "mpy     x0,y1,a", f"move    #>{h(R.TONE_K0)},x0", "add     x0,a", f"move    a,{X(0x0c)}")
    s += knob(0xd, 0x7f0000, "x0") + L("move    #>$7fffff,a", "sub     x0,a", f"move    a,{X(0x16)}", f"move    a,{X(0x17)}")
    s += "; targets: MIX (127 and above whole), the wet's level (none while a change is pending); VOC2 a call\n"
    s += knob(0x5, 0x7fffff, "x0") + L("move    x0,a", "move    #>$7f0000,x0", "cmp     x0,a", "move    #>$7fffff,y1",
                                         "tge     y1,a", f"move    a1,{X(0x1d)}", "move    #>$7fffff,a", f"move    {X(0x21)},b",
                                         "tst     b", "move    #>0,y0", "tne     y0,a", f"move    a1,{X(0x1e)}")
    s += knob(0x3, 0x7fffff, "x0") + L(f"move    x0,{X(0x13)}")
    s += "; the first call starts every run on its target; later the steps glide at GLID's rate\n"
    s += L(f"move    {X(0x22)},a", "tst     a", "bne     pbs1")
    for src, dst in ((0x23, 0x05), (0x24, 0x08), (0x1d, 0x0f), (0x1e, 0x11)):
        s += L(f"move    {X(src)},x0", f"move    x0,{X(dst)}")
    s += L("move    #>$1,x0", f"move    x0,{X(0x22)}", "bra     pbs2")
    s += "pbs1:\n"
    for run, tgt in ((0x05, 0x23), (0x08, 0x24)):
        s += L(f"move    {X(run)},a", f"move    {X(tgt)},b", "sub     a,b", "move    b,x0", f"move    {X(0x25)},y1",
               "mac     x0,y1,a", f"move    a,{X(run)}")
    s += "pbs2:\n"
    for tgt, run, sh in ((0x1d, 0x0f, 4), (0x1e, 0x11, 8)):
        s += L(f"move    {X(tgt)},a", f"move    {X(run)},x0", "sub     x0,a", f"asr     #{sh},a,a", f"move    a,{X(run + 1)}")
    return s


def sample_loop():
    s = "; The sample loop\n" + L("move    #>$1,n0", "do      n7,>pbsl")
    for r in R.RUNS:
        s += L(f"move    {X(r)},a", f"move    {X(r + 1)},x0", "add     x0,a", f"move    a,{X(r)}")
    s += "; the frame; the call's input OR'd (nonzero: something came in); the write frame + DMIN\n"
    s += L("move    x:(r0),x1", "move    x:(r0+n0),y0", f"move    x1,{X(0x28)}", f"move    y0,{X(0x29)}", f"move    {X(0x18)},a",
           "or      x1,a", "or      y0,a", f"move    a1,{X(0x18)}", f"move    {X(0x02)},a", f"move    #>{R.DMIN},x0", "add     x0,a",
           f"move    a1,{X(0x35)}")
    s += "; the two voices (each returns b = L, a = R)\n"
    s += L("lua     (r7+$03),r1", "bsr     pbvc", f"move    b,{X(0x2a)}", f"move    a,{X(0x2b)}", "lua     (r7+$06),r1",
           "bsr     pbvc", f"move    b,{X(0x2c)}", f"move    a,{X(0x2d)}")
    s += "; the wet: voice 1 + voice 2 x VOC2, WIDE's gains\n"
    s += L(f"move    {X(0x13)},x0", f"move    {X(0x17)},y1", "mpy     x0,y1,a", "move    a,y1", f"move    {X(0x2a)},a",
           f"move    {X(0x2c)},x0", "mac     x0,y1,a", f"move    a,{X(0x2a)}", f"move    {X(0x2b)},x0", f"move    {X(0x16)},y1",
           "mpy     x0,y1,a", f"move    {X(0x2d)},x0", f"move    {X(0x13)},y1", "mac     x0,y1,a", f"move    a,{X(0x2b)}")
    s += "; TONE: t += k (w - t)\n"
    for st, w in ((0x0d, 0x2a), (0x0e, 0x2b)):
        s += L(f"move    {X(st)},a", f"move    {X(w)},b", "sub     a,b", "move    b,x0", f"move    {X(0x0c)},y1",
               "mac     x0,y1,a", f"move    a,{X(st)}")
    s += L(f"move    {X(0x0d)},a", "abs     a", f"move    {X(0x19)},b", "cmp     a,b", "tlt     a,b", f"move    {X(0x0e)},a",
           "abs     a", "cmp     a,b", "tlt     a,b", f"move    b,{X(0x19)}")
    s += "; the ring: half the input + the wet x the feedback, at the write frame; frame 0 also into the guard\n"
    s += L(f"move    {X(0x37)},b", f"move    {X(0x02)},a", "tst     a", f"move    {X(0x36)},x0", "teq     x0,b", "move    b1,r4",
           "asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5", f"move    {X(0x28)},a", "asr     a",
           f"move    {X(0x0d)},x0", f"move    {X(0x15)},y1", "mac     x0,y1,a", "move    a,x1", "move    x1,y:(r5)+",
           "move    x1,y:(r4)+", f"move    {X(0x29)},a", "asr     a", f"move    {X(0x0e)},x0", "mac     x0,y1,a", "move    a,x1",
           "move    x1,y:(r5)", "move    x1,y:(r4)", f"move    {X(0x02)},a", "move    #>$1,x0", "sub     x0,a",
           f"move    #>{h(R.N - 1)},x0", "and     x0,a", f"move    a1,{X(0x02)}")
    s += "; MIX: the wet (x2) x MIX x the wet's level + the dry x (1 - MIX)\n"
    s += L(f"move    {X(0x0f)},x0", f"move    {X(0x11)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1f)}", "move    #>$7fffff,a",
           "sub     x0,a", "move    a,y0")
    for st, d in ((0x0d, 0x28), (0x0e, 0x29)):
        s += L(f"move    {X(st)},a", "asl     a", "move    a,x0", f"move    {X(0x1f)},y1", "mpy     x0,y1,a",
               f"move    {X(d)},x0", "move    y0,y1", "mac     x0,y1,a", "move    a,x:(r0)+")
    s += "pbsl:\n" + L("nop", "rts")
    return s


def voice():
    s = "; One voice (r1 at its block: phase hi, lo, step): the phase, the crossfade, two heads; out b = L, a = R\n"
    s += "pbvc:\n" + L("move    x:(r1),a", "move    x:(r1+1),a0", "move    x:(r1+2),x0", f"move    {X(0x09)},y1",
                      "mpy     x0,y1,b", "add     b,a", "and     #>$7fffff,a", "move    a1,x:(r1)", "move    a0,x:(r1+1)",
                      "move    a1,b", "move    #>$400000,x0", "sub     x0,b", "asl     #1,b,b", "abs     b",
                      "move    #>$7fffff,a", "sub     b,a", "move    a,x0", "move    x0,a", "move    #>$400000,y0",
                      "sub     y0,a", "move    a,x0", f"move    {X(0x0b)},y1", "mpy     x0,y1,a", "asl     #6,a,a",
                      "add     y0,a", f"move    a,{X(0x2e)}", "move    #>$7fffff,a", f"move    {X(0x2e)},x0", "sub     x0,a",
                      f"move    a,{X(0x2f)}", "move    x:(r1),x0", "bsr     pbhd", "move    a,x0", f"move    {X(0x2e)},y1", "mpy     x0,y1,a",
                      f"move    a,{X(0x31)}", "move    y0,x0", "mpy     x0,y1,a", f"move    a,{X(0x30)}", "move    x:(r1),a",
                      "move    #>$400000,x0", "add     x0,a", "and     #>$7fffff,a", "move    a1,x0", "bsr     pbhd",
                      "move    a,x0", f"move    {X(0x2f)},y1", f"move    {X(0x31)},a", "mac     x0,y1,a", "move    y0,x0",
                      f"move    {X(0x30)},b", "mac     x0,y1,b", "rts")
    return s


def head():
    s = "; One head at phase x0: the frame DMIN + p L back and the older one, four words in a row; out y0 = L, a = R\n"
    s += "pbhd:\n" + L(f"move    {X(0x0a)},y1", "mpy     x0,y1,a", "asr     #11,a,a", "move    a0,b", "lsr     b",
                      "move    b1,y1", f"move    {X(0x35)},b", "move    a1,x0", "add     x0,b", f"move    #>{h(R.N - 1)},x0",
                      "and     x0,b", "asl     b", f"move    {X(0x00)},x0", "add     x0,b", "move    b1,r5",
                      "move    y:(r5)+,a", "move    y:(r5)+,x1", "move    y:(r5)+,b", "sub     a,b", "move    b,x0",
                      "mac     x0,y1,a", "move    a,y0", "move    y:(r5),b", "move    x1,a", "sub     a,b", "move    b,x0",
                      "mac     x0,y1,a", "rts")
    return s


def shift_word():
    c = R.EXPQ
    s = "; s = (1 - 2^x) / 2 from x1 = x / 2: by halves, h = 0.5 x 2^(2 yh) from the polynomial; out a\n"
    s += "pbsw:\n" + L("clr     b", "move    x1,a", "tst     a", "move    #>$400000,x0", "tge     x0,b", f"move    b1,{X(0x1c)}",
                      "sub     b,a", "move    a,y1", f"move    #>{h(c[4])},x0")
    for k in (3, 2, 1, 0):
        s += L(f"move    #>{h(c[k])},b", "mac     x0,y1,b", "move    b,x0")
    s += L(f"move    {X(0x1c)},y1", "mpy     x0,y1,a", "asl     #1,a,a", "move    a,y1", "move    #>$400000,a", "sub     x0,a",
           "sub     y1,a", "rts")
    return s


def modes():
    s = "; The window's constants for the mode asked for ($27): Lr, LQ, SQ\n"
    s += "pbmd:\n" + L(f"move    {X(0x27)},a", f"move    a1,{X(0x20)}", "tst     a", "beq     pbd0", "move    #>$010000,x0",
                      "cmp     x0,a", "beq     pbd1")

    def table(m):
        return "".join(L(f"move    #>{h(v)},x0", f"move    x0,{X(off)}") for v, off in zip(R.MODES[m], (0x09, 0x0a, 0x0b)))
    s += table(2) + L("bra     pbd9")
    s += "pbd0:\n" + table(0) + L("bra     pbd9")
    s += "pbd1:\n" + table(1)
    s += "pbd9:\n" + L("rts")
    return s


def proc():
    s = "proc:\n" + L(f"move    {X(0x01)},a", "tst     a", "beq     pbzz", "move    #>$ffffff,m1", "move    #>$ffffff,m3",
                      "move    #>$ffffff,m4", "move    #>$ffffff,m5")
    s += mode_logic() + pitch() + quiet_and_targets() + sample_loop()
    return s


def main():
    src = HEADER + init() + proc() + voice() + head() + shift_word() + modes() + "pbzz:\n" + L("rts")
    (HERE / "engine.asm").write_text(src)
    print("wrote engine.asm,", src.count("\n"), "lines")


if __name__ == "__main__":
    main()
