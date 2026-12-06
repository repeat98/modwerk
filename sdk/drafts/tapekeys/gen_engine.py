#!/usr/bin/env python3
"""Writes engine.asm from reference.py's constants: python3 -B gen_engine.py. verify.py holds the result to the
model bit for bit; edit this file, not engine.asm."""
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

# temporaries past the model's state words
KC, SEG, IL, IR, NZ, GG, OFF, WORD, F, NFT, TMPL, TMPR, GG2, R1T = (0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25,
                                                                    0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b)
T1, AFL = 0x39, 0x3a
UT, KU, DG = 0x3e, 0x3f, 0x40
STATE_WORDS = 0x3e


def h(v):
    return "$%06x" % (v & 0xffffff)


def X(off):
    return "x:(r7+$%02x)" % off


def L(*ins):
    return "".join("        " + i + "\n" for i in ins)


HEADER = f"""; TAPEKEYS -- an original tape-replay keyboard effect for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes into a stereo ring in the slot's buffer ({R.NF} frames of L and R,
; the write frame counting down, frame 0 repeated after the ring as a guard;
; {R.R} words, which an FX1 slot's 3,072 holds). Each trig of the track (its frame
; word, r6+$18 on FX1 and r6+$12 on FX2: bit 15 in the trig's block, the low
; nibble its sample; a counter of the block's frames places it, as stock splits
; the calls at that sample) starts a note: the read head starts on the input
; and falls behind it by the note's own offset (flat, limited so the head stays
; in the ring for the whole TAPE) plus a decaying get-up (GTUP: up to 4 % flat,
; about 60 ms); the swell (SWEL) brings it in; TAPE seconds later the note is
; cut (5 ms) or faded (250 ms, END), to exact silence. MECH adds the running
; machine under the note (a little hiss and rumble, the motor's hum, capstan
; ticks and wobble, the tape's scrape) and a clunk when the tape runs out;
; CLIK the roller's rounded thunk at the trig. TONE: a one-pole low-pass.
; MIX blends with the dry track. Before the first trig the track passes dry, and once
; the tape ran out the dry comes back at END's pace (CUT 5 ms, FADE 250 ms).
;
; Knobs (value<<16): TAPE r6+0 (0-11: 1-12 s), SWEL r6+1, GTUP r6+2, SPRD r6+3,
; MECH r6+4, MIX r6+5; END slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; CLIK slot 8 (r6+$d bits 16-23).
;
; State (X, offsets from r7; init clears $00..${STATE_WORDS - 1:02x}): see reference.py. Every
; product is the signed mpy/mac x0,y1 form; labels are tk and two characters.
; CYCLES_FORWARD_BRANCHES
"""


def lcg():
    """The noise word: n = n K + C (mod 2^24)."""
    return L(f"move    {X(R.NOISE)},x0", f"move    #>{h(R.LCG_K)},y1", "mpy     x0,y1,a", "asr     a", "move    a0,a",
             f"move    #>{h(R.LCG_C)},x0", "add     x0,a", f"move    a1,{X(R.NOISE)}")


def wave():
    """a = 4 x0 (1 - |x0|), a sine's shape (move it out with limiting)."""
    return L("move    x0,a", "abs     a", "move    #>$7fffff,b", "sub     a,b", "move    b,y1", "mpy     x0,y1,a", "asl     #2,a,a")


def init():
    s = "init:\n" + L("clr     a", "move    r7,r5", "move    #>$ffffff,m5", f"do      #${STATE_WORDS:x},>tki0", "move    a,x:(r5)+")
    s += "tki0:\n" + L("nop", "move    x:>$213,r4", "move    #>$ffffff,m4", "nop", "move    x:(r4),x0",
                      f"move    x0,{X(R.BASE)}", "move    x0,a", "move    #>$4000,x0", "sub     x0,a", "clr     b",
                      "move    #>$1,x0", "tst     a", "tlt     x0,b", f"move    b1,{X(R.FX1)}",
                      f"move    {X(R.BASE)},r4", "clr     a", f"move    #>{R.R},x0", "do      x0,>tki1", "move    a,y:(r4)+")
    s += "tki1:\n" + L("nop", "rts")
    return s


def knobs():
    s = "; the knobs, every call\n"
    s += L("move    x:(r6+$0),a", "and     #>$7f0000,a", "move    #>$0b0000,x0", "cmp     x0,a", "tgt     x0,a",
           "asr     #16,a,a", f"move    a1,{X(R.TAPE)}", "move    #>$1,x0", "add     x0,a", "move    a1,x0",
           "move    #>44100,y1", "mpy     x0,y1,a", "asr     a", f"move    a0,{X(R.TS)}")
    s += "; SWEL: k = slow + u^4 (fast - slow), u = 1 - SWEL\n"
    s += L("move    #>$7f0000,a", "move    x:(r6+$1),b", "and     #>$7f0000,b", "move    b1,x0", "sub     x0,a",
           "move    a1,x0", "move    a1,y1", "mpy     x0,y1,a", "move    a1,x0", "move    a1,y1", "mpy     x0,y1,a",
           "move    a1,x0", f"move    #>{h(R.KS_D)},y1", "mpy     x0,y1,a", f"move    #>{h(R.KS_SLOW)},x0", "add     x0,a",
           f"move    a1,{X(R.KS)}")
    s += L("move    x:(r6+$2),a", "and     #>$7f0000,a", f"move    a1,{X(R.G0)}",
           "move    x:(r6+$3),a", "and     #>$7f0000,a", f"move    a1,{X(R.SPR)}",
           "move    x:(r6+$4),a", "and     #>$7f0000,a", "move    a1,x0", f"move    #>{h(R.HEADK)},y1", "mpy     x0,y1,a",
           f"move    a1,{X(R.HM)}", f"move    #>{h(R.RUMK)},y1", "mpy     x0,y1,a", f"move    a1,{X(R.RM)}",
           f"move    #>{h(R.HUMK)},y1", "mpy     x0,y1,a", f"move    a1,{X(R.HUM)}", f"move    #>{h(R.TICKK)},y1",
           "mpy     x0,y1,a", f"move    a1,{X(R.TKL)}", f"move    #>{R.SCRK},y1", "mpy     x0,y1,a", f"move    a1,{X(R.THR)}",
           f"move    #>{h(R.WDK)},y1", "mpy     x0,y1,a", f"move    a1,{X(R.WD)}", f"move    #>{h(R.CLUNKK)},y1",
           "mpy     x0,y1,a", f"move    a1,{X(R.CM)}",
           "move    x:(r6+$d),a", "and     #>$7f0000,a", "move    a1,x0", f"move    #>{h(R.THK)},y1", "mpy     x0,y1,a",
           f"move    a1,{X(R.TM)}")
    s += "; MIX: 127 is the tape alone, else mx + mx / 128\n"
    s += L("move    x:(r6+$5),a", "and     #>$7f0000,a", "tfr     a,b", "asr     #7,b,b", "add     a,b",
           "move    #>$7fffff,y0", "move    #>$7f0000,x0", "cmp     x0,a", "teq     y0,b", f"move    b1,{X(R.MX)}",
           "move    b1,x0", "move    #>$7fffff,a", "sub     x0,a", f"move    a1,{X(R.DRY)}")
    s += L("move    x:(r6+$c),a", "and     #>$00ff00,a", "asl     #8,a,a", "move    a1,x0", f"move    #>{h(R.KT_D)},y1", "mpy     x0,y1,a",
           f"move    #>{h(R.KT_LO)},x0", "add     x0,a", f"move    a1,{X(R.KT)}", "move    a1,x0", "move    #>$7fffff,a",
           "sub     x0,a", f"move    a1,{X(R.NKT)}",
           f"move    #>{h(R.KCUT)},b", f"move    #>{h(R.KFADE)},y0", "move    x:(r6+$c),a", "and     #>$7f0000,a",
           "tne     y0,b", f"move    b1,{X(R.KE)}")
    return s


def trig_and_segments():
    s = "; the trig: the word of this slot; its sample against where this call starts in the block (the a = 0 call\n"
    s += "; at 0, the a = 1 call at 16 - n7), so no count runs from call to call\n"
    s += L(f"move    {X(R.FX1)},b", "tst     b", "move    x:(r6+$12),a", "beq     tkw1", "move    x:(r6+$18),a")
    s += "tkw1:\n" + L(f"move    a1,{X(WORD)}", "and     #>$f,a", f"move    {X(AFL)},b", "tst     b", "beq     tkw2", "move    #>$10,b",
                      "move    n7,x0", "sub     x0,b", "move    b1,x0", "sub     x0,a")
    s += "tkw2:\n" + L(f"move    a1,{X(OFF)}")
    s += "; a trig fires once: at its sample in this call, at once when past, at the next call's start when later\n"
    s += L(f"move    {X(WORD)},a", f"and     #>{h(R.TRIG)},a", "bne     tkb1", "clr     a", f"move    a,{X(R.LATCH)}",
           f"move    {X(R.PEND)},a", "tst     a", "beq     tkno", "clr     b", f"move    b,{X(R.PEND)}", f"move    b,{X(OFF)}",
           "bra     tkfi")
    s += "tkb1:\n" + L(f"move    {X(R.LATCH)},a", "tst     a", "bne     tkno", f"move    {X(OFF)},a", "clr     b", "tst     a",
                      "tlt     b,a", f"move    a1,{X(OFF)}", "move    n7,x0", "cmp     x0,a", "blt     tkfr", "move    #>$1,x0",
                      f"move    x0,{X(R.PEND)}", "bra     tkno")
    s += "tkfr:\n" + L("move    #>$1,x0", f"move    x0,{X(R.LATCH)}", "clr     b", f"move    b,{X(R.PEND)}")
    s += "tkfi:\n" + L(f"move    {X(OFF)},a", "tst     a", "beq     tkt0", f"move    a1,{X(SEG)}", "bsr     tksg")
    s += "tkt0:\n" + L("bsr     tktr", "move    n7,a", f"move    {X(OFF)},x0", "sub     x0,a", f"move    a1,{X(SEG)}", "bsr     tksg",
                      "rts")
    s += "tkno:\n" + L("move    n7,x0", f"move    x0,{X(SEG)}", "bsr     tksg", "rts")
    return s


def trig():
    s = "; a note starts: its offset (flat, at most the TAPE's cap) and level from two noise words\n"
    s += "tktr:\n" + lcg() + L(f"move    a1,{X(R1T)}")
    s += L(f"move    {X(R.TAPE)},a", f"move    #>{R.CAPS[0]},b")
    for t in range(1, 12):
        s += L(f"move    #>{t},x0", "cmp     x0,a", f"move    #>{R.CAPS[t]},y0", "teq     y0,b")
    s += L(f"move    {X(R.SPR)},x0", f"move    #>{R.SPRK},y1", "mpy     x0,y1,a", "move    a1,y1", f"move    {X(R1T)},a",
           "and     #>$7fffff,a", "move    a1,x0", "mpy     x0,y1,a", "cmp     b,a", "tgt     b,a", f"move    a1,{X(R.O)}")
    s += lcg()
    s += L(f"move    {X(R.SPR)},x0", f"move    #>{h(R.LVK)},y1", "mpy     x0,y1,a", "move    a1,y1", f"move    {X(R.NOISE)},x0",
           "mpy     x0,y1,a", "move    #>$400000,x0", "add     x0,a", f"move    a1,{X(R.LVL)}",
           "clr     a", f"move    a,{X(R.D)}", f"move    a,{X(R.ENV)}", f"move    a,{X(R.CNT)}", f"move    {X(R.G0)},x0",
           f"move    x0,{X(R.G)}", "move    #>$7fffff,x0", f"move    x0,{X(R.TGT)}", f"move    x0,{X(R.TH)}", "move    #>$1,x0",
           f"move    x0,{X(R.STARTED)}", "move    #>$7fffff,x0", f"move    x0,{X(R.TA)}",
           f"move    {X(R.TM)},x0", f"move    x0,{X(R.TLV)}", "clr     a", f"move    a,{X(R.CP)}", "rts")
    return s


def segment():
    s = "; a run of frames: the tape's end, the envelope's rate, the samples, the count\n"
    s += "tksg:\n" + L(f"move    {X(R.CNT)},a", f"move    {X(R.TS)},x0", "cmp     x0,a", "blt     tkg1", f"move    {X(R.TGT)},a",
                      "tst     a", "beq     tkg1", "clr     b", f"move    b,{X(R.TGT)}", "move    #>$7fffff,x0",
                      f"move    x0,{X(R.TH)}", f"move    x0,{X(R.TA)}", f"move    {X(R.CM)},x0", f"move    x0,{X(R.TLV)}")
    s += "tkg1:\n" + L(f"move    {X(R.TGT)},a", "tst     a", "bne     tkg2", f"move    {X(R.ENV)},a", f"move    #>{h(R.SILENT)},x0",
                      "cmp     x0,a", "bge     tkg2", "clr     a", f"move    a,{X(R.ENV)}")
    s += "tkg2:\n" + L(f"move    {X(R.KS)},b", f"move    {X(R.TGT)},a", "tst     a", "bne     tkg3", f"move    {X(R.KE)},b")
    s += "tkg3:\n" + L(f"move    b1,{X(KC)}")
    s += "; the dry: down to DRY within 5 ms while a note plays, back to the whole dry at END's pace once the tape ran out\n"
    s += L(f"move    {X(R.TGT)},a", "tst     a", "bne     tku1", f"move    {X(R.U)},a", f"move    #>{h(R.SILENT)},x0",
           "cmp     x0,a", "bge     tku1", "clr     a", f"move    a,{X(R.U)}")
    s += "tku1:\n" + L(f"move    {X(R.MX)},b", f"move    #>{h(R.KCUT)},y0", f"move    {X(R.TGT)},a", "tst     a", "bne     tku2",
                      "clr     b", f"move    {X(R.KE)},y0")
    s += "tku2:\n" + L(f"move    b1,{X(UT)}", f"move    y0,{X(KU)}", "move    #>$1,n0", f"move    {X(SEG)},x0", "do      x0,>tksl")
    s += sample()
    s += "tksl:\n" + L("nop", f"move    {X(R.CNT)},a", f"move    {X(SEG)},x0", "add     x0,a", "move    #>$400000,x0", "cmp     x0,a",
                      "tgt     x0,a", f"move    a1,{X(R.CNT)}", "rts")
    return s


def sample():
    s = "; the frame into the ring (frame 0 also into the guard)\n"
    s += L("move    x:(r0),x1", "move    x:(r0+n0),y0", f"move    x1,{X(IL)}", f"move    y0,{X(IR)}", f"move    {X(R.W)},a",
           "asl     a", f"move    {X(R.BASE)},x0", "add     x0,a", "move    a1,r4", "nop", "move    x1,y:(r4)+", "move    y0,y:(r4)",
           f"move    {X(R.W)},a", "tst     a", "bne     tks1", f"move    {X(R.BASE)},a", f"move    #>{R.GUARD},x0", "add     x0,a",
           "move    a1,r5", "nop", "move    x1,y:(r5)+", "move    y0,y:(r5)")
    s += "tks1:\n" + lcg()
    s += "; the get-up and the note's offset move the head back; it stops at the ring's end\n"
    s += L(f"move    {X(R.G)},x0", f"move    #>{R.GDEP},y1", "mpy     x0,y1,a", f"move    a1,{X(GG)}", f"move    #>{h(R.KG)},y1",
           "mpy     x0,y1,a", f"move    a1,{X(R.G)}", f"move    {X(R.D)},a", f"move    {X(R.O)},x0", "add     x0,a",
           f"move    {X(GG)},x0", "add     x0,a", f"move    #>{h(R.DMAXQ)},x0", "cmp     x0,a", "tgt     x0,a",
           f"move    a1,{X(R.D)}", "tfr     a,b", "asr     #12,b,b", "move    b1,b", f"move    {X(R.W)},x0", "add     x0,b",
           "tfr     b,a", f"move    #>{R.NF},x0", "sub     x0,a", "tge     a,b",
           f"move    {X(R.D)},a", "and     #>$000fff,a", "asl     #11,a,a", f"move    a1,{X(F)}", "move    a1,x0",
           "move    #>$7fffff,a", "sub     x0,a", f"move    a1,{X(NFT)}",
           "asl     b", f"move    {X(R.BASE)},x0", "add     x0,b", "move    b1,r4", "nop")
    s += "; the head: frames i and i + 1, interpolated\n"
    s += L("move    y:(r4)+,x0", f"move    {X(NFT)},y1", "mpy     x0,y1,a", "move    y:(r4)+,x0", "mpy     x0,y1,b",
           f"move    {X(F)},y1", "move    y:(r4)+,x0", "mac     x0,y1,a", "move    y:(r4),x0", "mac     x0,y1,b",
           f"move    a,{X(TMPL)}", f"move    b,{X(TMPR)}")
    s += "; TONE\n"
    for st, tmp in ((R.FL, TMPL), (R.FR, TMPR)):
        s += L(f"move    {X(st)},x0", f"move    {X(R.NKT)},y1", "mpy     x0,y1,a", f"move    {X(tmp)},x0", f"move    {X(R.KT)},y1",
               "mac     x0,y1,a", f"move    a,{X(st)}")
    s += "; the envelope toward its target; the note's gain\n"
    s += L(f"move    {X(R.TGT)},a", f"move    {X(R.ENV)},x0", "sub     x0,a", "move    a,x0", f"move    {X(KC)},y1",
           f"move    {X(R.ENV)},a", "mac     x0,y1,a", f"move    a,{X(R.ENV)}", f"move    {X(R.ENV)},x0", f"move    {X(R.LVL)},y1",
           "mpy     x0,y1,a", f"move    a1,{X(GG2)}")
    s += "; the motor's hum: a 48 Hz sine's shape and a little of its octave\n"
    s += L(f"move    {X(R.HP)},a", f"move    #>{h(R.HINC)},x0", "add     x0,a", f"move    a1,{X(R.HP)}", "move    a1,x0") + wave()
    s += L(f"move    a,{X(T1)}", f"move    {X(R.HP)},a", "asl     a", "move    a1,x0") + wave()
    s += L("move    a,x0", f"move    #>{h(R.H2K)},y1", "mpy     x0,y1,a", f"move    {X(T1)},x0", "add     x0,a", f"move    a,{X(T1)}")
    s += "; the tape's scrape: a tick of random size when the noise falls under MECH's threshold\n"
    s += L(f"move    {X(R.NOISE)},b", "and     #>$3fffff,b", "move    b1,y0", f"move    {X(R.THR)},x0")
    for st in (R.TK, R.TK2):
        s += L(f"move    {X(st)},b", f"move    {X(R.NOISE)},a", "and     #>$7fffff,a", "move    a1,a", "cmp     x0,a", "tlt     y0,b", f"move    b1,{X(st)}")
    s += "; the capstan: a tick at each turn\n"
    s += L(f"move    {X(R.CP)},a", f"move    #>{h(R.CINC)},x0", "add     x0,a", "tfr     a,b", "move    #>$400000,x0", "sub     x0,b",
           "sub     x0,b", "tge     b,a", f"move    a1,{X(R.CP)}", f"move    #>{h(R.CAPA)},y0", f"move    {X(R.TK)},b", "tge     y0,b",
           f"move    b1,{X(R.TK)}", f"move    {X(R.TK2)},b", "tge     y0,b", f"move    b1,{X(R.TK2)}")
    for st, k in ((R.TK, R.KTK), (R.TK2, R.KTK2)):
        s += L(f"move    {X(st)},x0", f"move    #>{h(k)},y1", "mpy     x0,y1,a", f"move    a1,{X(st)}")
    s += "; and the level's wobble with its turn\n"
    s += L(f"move    {X(R.CP)},a", "asl     a", "move    #>$400000,x0", "sub     x0,a", "sub     x0,a", "move    a1,x0") + wave()
    s += L("move    a,x0", f"move    {X(R.WD)},y1", "mpy     x0,y1,a", "move    a1,y1", f"move    {X(GG2)},x0", "mpy     x0,y1,a",
           "add     x0,a", f"move    a1,{X(GG2)}")
    s += "; mechanics: head noise and the thump's noise, filtered; the thump decays\n"
    for st, nk, k in ((R.HL, R.NKH, R.KH), (R.TL, R.NKTL, R.KTL)):
        s += L(f"move    {X(st)},x0", f"move    #>{h(nk)},y1", "mpy     x0,y1,a", f"move    {X(R.NOISE)},x0", f"move    #>{h(k)},y1",
               "mac     x0,y1,a", f"move    a,{X(st)}")
    s += L(f"move    {X(R.TL2)},x0", f"move    #>{h(R.NKTL)},y1", "mpy     x0,y1,a", f"move    {X(R.TL)},x0",
           f"move    #>{h(R.KTL)},y1", "mac     x0,y1,a", f"move    a,{X(R.TL2)}",
           f"move    {X(R.TH)},x0", f"move    #>{h(R.KTH)},y1", "mpy     x0,y1,a", f"move    a1,{X(R.TH)}",
           f"move    {X(R.TA)},x0", f"move    #>{h(R.KTA)},y1", "mpy     x0,y1,a", f"move    a1,{X(R.TA)}",
           "move    a1,x0", f"move    {X(R.TH)},a", "sub     x0,a", "move    a1,x0", f"move    {X(R.TLV)},y1", "mpy     x0,y1,a",
           "move    a1,y1", f"move    {X(R.TL2)},x0", "mpy     x0,y1,a", "asl     #3,a,a", f"move    a,{X(NZ)}",
           f"move    {X(R.ENV)},x0", f"move    {X(R.RM)},y1", "mpy     x0,y1,b", f"move    b1,{X(GG)}",
           f"move    {X(R.HM)},y1", "mpy     x0,y1,a", "move    a1,y1", f"move    {X(R.HL)},x0", f"move    {X(NZ)},a",
           "mac     x0,y1,a", f"move    {X(GG)},y1", f"move    {X(R.TL)},x0", "mac     x0,y1,a",
           f"move    {X(R.ENV)},x0", f"move    {X(R.HUM)},y1", "mpy     x0,y1,b", "move    b1,y1", f"move    {X(T1)},x0",
           "mac     x0,y1,a", f"move    {X(R.ENV)},x0", f"move    {X(R.TKL)},y1", "mpy     x0,y1,b", "move    b1,y1",
           f"move    {X(R.TK)},b", f"move    {X(R.TK2)},x0", "sub     x0,b", "move    b1,x0", "mpy     x0,y1,b", "move    b1,y1",
           f"move    {X(R.HL)},x0", "mac     x0,y1,a", f"move    a,{X(NZ)}")
    s += "; the dry's gain toward its target\n"
    s += L(f"move    {X(UT)},a", f"move    {X(R.U)},x0", "sub     x0,a", "move    a,x0", f"move    {X(KU)},y1",
           f"move    {X(R.U)},a", "mac     x0,y1,a", f"move    a,{X(R.U)}", f"move    {X(R.U)},x0", "move    #>$7fffff,a",
           "sub     x0,a", f"move    a1,{X(DG)}")
    s += "; out: the note x 2 + the mechanics, blended with the dry; before the first trig, the dry\n"
    for st, inp in ((R.FL, IL), (R.FR, IR)):
        s += L(f"move    {X(st)},x0", f"move    {X(GG2)},y1", "mpy     x0,y1,a", "asl     a", "move    a,x0", f"move    {X(NZ)},a",
               "add     x0,a", "move    a,x0", f"move    {X(R.MX)},y1", "mpy     x0,y1,a", f"move    {X(inp)},x0",
               f"move    {X(DG)},y1", "mac     x0,y1,a", f"move    {X(inp)},x1", f"move    {X(R.STARTED)},b", "tst     b",
               "teq     x1,a", "move    a,x:(r0)+")
    s += L(f"move    {X(R.W)},a", "move    #>$1,x0", "sub     x0,a", f"move    #>{R.NF - 1},x0", "tlt     x0,a",
           f"move    a1,{X(R.W)}")
    return s


def proc():
    s = "proc:\n" + L(f"move    a1,{X(AFL)}", "move    n7,b", "tst     b", "bgt     tkp1", "rts")
    s += "tkp1:\n" + L("move    #>$ffffff,m4", "move    #>$ffffff,m5")
    return s + knobs() + trig_and_segments()


def main():
    src = HEADER + init() + proc() + trig() + segment()
    (HERE / "engine.asm").write_text(src)
    print("wrote engine.asm,", src.count("\n"), "lines")


if __name__ == "__main__":
    main()
