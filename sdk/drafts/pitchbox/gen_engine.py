#!/usr/bin/env python3
"""Writes engine.asm from reference.py's constants: python3 -B gen_engine.py. verify.py holds the result to the
model bit for bit; edit this file, not engine.asm."""
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402


def h(v):
    return "$%06x" % (v & 0xffffff)


# A displaced move with a data-ALU register is one word for displacements -64..63 and two past them, so four words named
# only through X() (never walked by r1) sit under $40 in place of words named less often: the code names each word by its
# meaning (reference.py's offset) and X() places it.
PLACE = {0x4b: 0x34, 0x5b: 0x36, 0x36: 0x5b, 0x5a: 0x37, 0x37: 0x5a, 0x63: 0x3c, 0x3c: 0x63}


R1 = None   # while set, r1 holds r7 + R1 and X() names the words past $3f through it (one word, as x:(r1+d) is)


def X(off):
    off = PLACE.get(off, off)
    if R1 is not None and off > 0x3f:
        return "x:(r1+$%02x)" % (off - R1)
    return "x:(r7+$%02x)" % off


def r1_on():
    """r1 = r7 + $3f for the code that follows (lua, one word), so it names the state past $3f in one-word moves."""
    global R1
    R1 = 0x3f
    return L("lua     (r7+$3f),r1")


def r1_off():
    global R1
    R1 = None
    return ""


SHORT_MOVE = re.compile(r"^move    #>\$?([0-9a-f]+),(x0|x1|y0|y1|a|b|n[0-7])$")
SHORT_ALU = re.compile(r"^(cmp|add|sub)     #>\$([0-9a-f]{6}),(a|b)$")


def short(i):
    """The chip's one-word immediate where it has one for the same value, in the forms shipped modules run on units: a
    word whose low 16 bits are clear into x0-y1, a or b (`move #$xx`, the byte is bits 23-16, sign-extended as the long
    form is), 0-255 into an n register (`move #<`), and 0-63 into cmp, add or sub (`#<`)."""
    m = SHORT_MOVE.match(i)
    if m:
        v, reg = int(m.group(1), 16), m.group(2)
        if reg.startswith("n"):
            return f"move    #<${v:x},{reg}" if v < 256 else i
        if v & 0xffff == 0:
            return f"move    #${v >> 16:x},{reg}"
        return i
    m = SHORT_ALU.match(i)
    if m and int(m.group(2), 16) < 64:
        return f"{m.group(1)}     #<${int(m.group(2), 16):x},{m.group(3)}"
    return i


def L(*ins):
    return "".join("        " + note(short(i)) + "\n" for i in ins)


def note(i):
    """A word X() names through r1 carries its r7 offset as a comment, so verify.py's state gate (which reads the
    source's x:(r7+$nn)) sees every state word the engine names."""
    m = re.search(r"x:\(r1\+\$([0-9a-f]{2})\)", i) if R1 is not None else None
    return f"{i:<40}; x:(r7+${R1 + int(m.group(1), 16):02x})" if m else i


def knob(off, mask, dst):
    """A parameter word, masked, into dst (moved from a1, so a2 never matters)."""
    return L(f"move    x:(r6+${off:x}),a", f"and     #>{h(mask)},a", f"move    a1,{dst}")


def knob_low(off, dst):
    """A page-2 word's odd slot, bits 8-15, as value << 16."""
    return L(f"move    x:(r6+${off:x}),a", "and     #>$00ff00,a", "asl     #8,a,a", f"move    a1,{dst}")


def wrap(acc, tmp):
    """acc1 = acc1 - N when acc1 >= N (once)."""
    return L(f"tfr     {acc},{tmp}", f"sub     #>{R.N},{tmp}", f"tge     {tmp},{acc}")


def gain(src):
    """The crossfade 2S (tri/2 - C) of the phase in `src` (a register), limited to 0..1, into a. $3f holds 1/2 - C; asl #7
    cannot overflow (the product is under 1 in size), so its N is the result's sign and no tst is needed."""
    return L(f"move    {src},b", "sub     #>$400000,b", "abs     b", f"move    {X(0x3f)},a", "sub     b,a", "move    a,x0",
             "clr     b", f"move    {X(0x0b)},y1", "mpy     x0,y1,a", "asl     #7,a,a", "tlt     b,a")


HEADER = f"""; PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes into a stereo ring in the FX2 slot's buffer: {R.N} frames of
; L and R, the write frame counting down, then frames 0-31 again (a guard)
; and a dummy frame. On an FX1-sized slot (base under $4000) the frames pass
; dry. Each of two voices reads the ring with two heads half a window apart:
; the voice's phase p moves (1 - ratio) / L a sample, a head reads at
; DMIN + K + p L + its offset samples back (interpolated), and the heads
; crossfade by S (triangle - 1/2) + 1/2, limited to 0..1, so one plays alone
; except near the other's wrap. While a head is silent after its wrap, each
; full call tries one more offset in -K..K, by four words 8 frames apart,
; against the playing head and keeps the best match: a waveform-matched splice.
; Each voice's window follows its pitch within MODE (long, mid, up): SMTH
; {R.WINDOWS[0]}, TIGHT {R.WINDOWS[1]}, GRIT {R.WINDOWS[2]}; long under 1.5
; semitones either way and from -6.5 down, up from +6.5. It halves or doubles
; while one head plays alone: the phase's low bits move so that head's place
; stays exact (its offset takes the whole frames), the silent head starts again.
; Crossfade S: SMTH and TIGHT 8, GRIT 64 (hard); K 256, 128, 128. A MODE word
; of 3 (the drafts' ARP, removed) plays SMTH. The ratio is 2^x from a 4th-order
; polynomial, one voice a full call in turn; the step glides to it at GLID's
; rate on GLID's lower half (log-spaced, about 10 ms to 4 s); on the upper half
; a trig (r6+$12 bit 15, in the frame's last call, which under a split starts
; at the trig) multiplies the ratio by q (2 at 64, 3.97 from 96) and q falls
; back to 1 at a constant rate in octaves (40 ms at 64 to 3 s at 127). DTUN detunes the voices apart,
; drifting. DLY2 delays voice 2 up to 100 ms (sliding a sample a sample).
; Voice 2 is scaled by VOC2; WIDE turns voice 1 left and voice 2 right. The
; wet passes TONE's one-pole low-pass, is fed back into the ring at FDBK (at
; most 0.85) and crossfaded with the dry by MIX (D = m (2 - m), the dry's
; gain less one -m^2). FDBK 127 freezes: the ring's writes crossfade to what
; it holds (H = 2F), so it keeps 174 ms as a loop the voices play. A MODE change fades the wet
; out and swaps once nearly silent. A call after a silent one whose wet stayed
; faint clears the feedback and TONE's states. The first {R.R // R.CLEAR + 1}
; calls clear the ring, {R.CLEAR} words each, the frames passing dry. A call
; ending short of the block only plays, but never two in a row.
;
; Knobs (value<<16): PTCH r6+0 (0-24), FINE r6+1, INTV r6+2 (0-24), VOC2 r6+3,
; FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; WIDE slot 8 (r6+$d bits 16-23), GLID slot 9, DTUN slot 10 (r6+$e bits
; 16-23), DLY2 slot 11 (bits 8-15).
;
; State (X, offsets from r7; init clears $00..${R.STATE - 1:02x}): see reference.py,
; except what the engine keeps in its own form: $3f 1/2 - C, $14 VOC2 x
; WIDE's gain (a call), $v+d each voice's step x Lr (rounded), $4a/$62 voice
; 1's base + head A's and B's offsets, $5a voice 2's base + the write frame.
; Every product is the signed mpy/mac(r) x0,y1 form; labels are pb and two
; characters.
; CYCLES_FORWARD_BRANCHES
"""


def init():
    s = "init:\n" + L("clr     a", "move    r7,r5", "move    #>$ffffff,m5", f"do      #{R.STATE},>pbi0", "move    a,x:(r5)+")
    s += "pbi0:\n" + L("nop", "move    x:>$213,r4", "move    #>$ffffff,m4", "nop", "move    x:(r4),x0",
                      f"move    x0,{X(0x00)}", "move    x0,a", "move    #>$4000,x0", "sub     x0,a", "clr     b",
                      "move    #>$1,x0", "tst     a", "tpl     x0,b", f"move    b,{X(0x01)}", f"move    {X(0x00)},a",
                      f"move    #>{R.GUARD},x0", "add     x0,a", f"move    a1,{X(0x36)}", f"move    #>{R.DUMMY - R.GUARD},x0",
                      "add     x0,a", f"move    a1,{X(0x37)}", "tst     b", "beq     pbi2",
                      # the ring is cleared by the first calls, CLEAR words each (pbcl), never all at once here: a Part
                      # switch starts several instances in one frame. $03 the words left, $04 the next chunk's first
                      # word, $05 the last chunk's (it overlaps the one before, so no chunk passes the ring's end).
                      f"move    #>{R.R},x0", f"move    x0,{X(0x03)}", f"move    {X(0x00)},a", f"move    a1,{X(0x04)}",
                      f"move    #>{R.R - R.CLEAR},x0", "add     x0,a", f"move    a1,{X(0x05)}")
    s += "pbi2:\n" + L("rts")
    return s


def mode_logic():
    s = "; MODE: at once on the first call; a change fades the wet out and swaps once it is nearly silent\n"
    s += L("move    x:(r6+$c),a", "and     #>$7f0000,a", "move    #>$030000,x0", "cmp     x0,a", "tgt     x0,a",
           f"move    a1,{X(0x27)}", f"move    {X(0x22)},a", "tst     a", "beq     pbmx")
    s += L(f"move    {X(0x21)},a", "tst     a", "beq     pbm2", f"move    {X(0x11)},a", "cmp     #>$001000,a", "bge     pbm9")
    s += "pbmx:\n" + L("bsr     pbmd", "clr     a", f"move    a,{X(0x21)}", "bra     pbm9")
    s += "pbm2:\n" + L(f"move    {X(0x27)},a", f"move    {X(0x20)},x0", "cmp     x0,a", "beq     pbm9", "move    #>$1,x0",
                      f"move    x0,{X(0x21)}")
    s += "pbm9:\n"
    return s


def interp():
    """The frame at r5 and the one older, interpolated by y1 (n5 = 2): l0, l1, then r0 (read beside the
    left mac) and r1; out y0 = L, b = R."""
    return L("move    y:(r5)+n5,a", "move    y:(r5)-,b", "sub     a,b", "move    b,x0", "mac     x0,y1,a         y:(r5)+n5,b",
             "move    a,y0", "move    y:(r5),a", "sub     b,a", "move    a,x0", "mac     x0,y1,b")


def clear_chunk():
    """While the ring is not yet clear ($03 words left), a call clears the next CLEAR words of it and passes the frames
    dry; the effect starts on the call after the last chunk, from the state init left."""
    s = "; the ring: CLEAR words a call until it is clear, the frames passing dry meanwhile\n"
    s += L(f"move    {X(0x03)},a", "tst     a", "beq     pbc9", f"move    #>{R.CLEAR},x0", "sub     x0,a", "tst     a",
           "ble     pbc1", f"move    a1,{X(0x03)}", f"move    {X(0x04)},r4", f"move    {X(0x04)},a", "add     x0,a",
           f"move    a1,{X(0x04)}", "bra     pbc2")
    s += "pbc1:\n" + L("clr     a", f"move    a,{X(0x03)}", f"move    {X(0x05)},r4", "nop")
    s += "pbc2:\n" + L("move    #>$ffffff,m4", "clr     a", f"do      #{R.CLEAR},>pbc3", "move    a,y:(r4)+")
    s += "pbc3:\n" + L("nop", "rts")
    return s + "pbc9:\n"


def full_call():
    s = "; a full call does the frame's work: one that ends a 16-frame block (r0 + 2 n7 a multiple of 32), the very first,\n"
    s += "; or one after a light call ($35): a call that ends short of the block (a split's first) is light, holding the runs,\n"
    s += "; but never two in a row, so the knobs reach the sound whatever the calls' shape (the unit's are mostly 8 frames,\n"
    s += "; split anywhere: 10 December 2026, bcab56a8 latched them). Not the dispatcher's a register (6a28f3c6)\n"
    s += L("clr     b", "move    #>$1,y0", "move    n7,a", "asl     a", "move    r0,x0", "add     x0,a", "and     #>$00001f,a",
           "teq     y0,b", f"move    {X(0x22)},a", "tst     a", "teq     y0,b", f"move    {X(0x35)},a", "tst     a", "tne     y0,b",
           "tst     b", "bne     pbfu", f"move    y0,{X(0x35)}", "clr     a", f"move    a,{X(0x10)}",
           f"move    a,{X(0x07)}", "bra     pblp")
    s += "pbfu:\n" + L("clr     a", f"move    a,{X(0x35)}", "move    #>$ffffff,m1", "move    #>$ffffff,m3")
    s += mode_logic()
    s += "; the drift's phase, a full call's worth\n"
    s += L(f"move    {X(0x3d)},a", f"add     #>{h(R.THETA16)},a", f"move    a1,{X(0x3d)}")
    return s


def wanted(v):
    """The window voice v's pitch (x1, units of 2400 cents) asks for: up from +6.5, long under 1.5 either way and from
    -6.5 down, the mode's middle one between; into $v+f."""
    return L(f"move    {X(0x0a)},b", "move    x1,a", f"move    {X(0x23)},y0", f"cmp     #>{h(R.T_UP)},a", "tge     y0,b",
             f"move    {X(0x09)},y0", f"cmp     #>{h(-R.T_UP)},a", "tle     y0,b", "abs     a", f"cmp     #>{h(R.T_SMALL)},a",
             "tlt     y0,b", f"move    b1,{X(v + 15)}")


def pitch_sub():
    """pbvp, for the voice at r1: DTUN's drift from the phase in a and the depth (+-) in $1b, the pitch in units of 2400
    cents from the semitone word in $1e and FINE ($1a), the window it asks for (+f) and the step's target s / 2 (+$21)."""
    c = R.EXPQ
    s = "; one voice's drift, pitch, window and step target (r1 the voice, a the drift's phase, $1b the depth, $1e PTCH or INTV)\n"
    s += "pbvp:\n" + L("move    a1,x1", "abs     a", "move    #>$7fffff,b", "sub     a,b", "move    b,y1", "move    x1,x0", "mpy     x0,y1,a",
                      "asl     #2,a,a", "move    a,x0", f"move    #>{h(R.DRIFTA)},y1", "mpy     x0,y1,a", f"add     #>{h(R.DRIFT0)},a",
                      "move    a,y1", f"move    {X(0x1b)},x0", "mpy     x0,y1,a", f"move    a,{X(0x1d)}", f"move    {X(0x1e)},x0",
                      f"move    #>{h(R.K_SEMI)},y1", "mpy     x0,y1,a", "asl     #3,a,a", "sub     #>$400000,a",
                      f"move    {X(0x1a)},x0", "add     x0,a", f"move    {X(0x1d)},x0", "add     x0,a", "move    a,x1")
    s += "; s = (1 - 2^x) / 2 from x1 = x / 2: by halves, h = 0.5 x 2^(2 yh) from the polynomial; then s / 2\n"
    s += L("clr     b", "move    x1,a", "tst     a", "move    #>$400000,x0", "tge     x0,b", f"move    b1,{X(0x1c)}",
           "sub     b,a", "move    a,y1", f"move    #>{h(c[4])},x0")
    for k in (3, 2, 1, 0):
        s += L(f"move    #>{h(c[k])},b", "mac     x0,y1,b", "move    b,x0")
    s += L(f"move    {X(0x1c)},y1", "mpy     x0,y1,a", "asl     #1,a,a", "move    a,y1", "move    #>$400000,a", "sub     x0,a",
           "sub     y1,a", "asr     a", "move    a,x:(r1+$21)")
    s += "; the window the pitch asks for: up from +6.5, long under 1.5 either way and from -6.5 down, else the middle\n"
    s += L(f"move    {X(0x0a)},b", "move    x1,a", f"move    {X(0x23)},y0", f"cmp     #>{h(R.T_UP)},a", "tge     y0,b",
           f"move    {X(0x09)},y0", f"cmp     #>{h(-R.T_UP)},a", "tle     y0,b", "abs     a", f"cmp     #>{h(R.T_SMALL)},a",
           "tlt     y0,b", "move    b1,x:(r1+15)", "rts")
    return s


def pitch():
    s = "; FINE and DTUN's depth; each voice's pitch (pbvp): both on the first call, then one a full call in turn\n"
    s += knob(0x1, 0x7fffff, "x0") + L("move    x0,b", "sub     #>$400000,b", "move    b,x0",
                                         f"move    #>{h(R.K_FINE)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1a)}")
    s += knob(0xe, 0x7f0000, "x0") + L(f"move    #>{h(R.K_DTUN)},y1", "mpy     x0,y1,a", f"move    a,{X(0x2c)}")
    v1 = (knob(0x0, 0x7fffff, X(0x1e)) + L(f"move    {X(0x2c)},x0", f"move    x0,{X(0x1b)}", "lua     (r7+$20),r1",
          "lua     (r1+$20),r1", f"move    {X(0x3d)},a", "bsr     pbvp"))
    v2 = (knob(0x2, 0x7fffff, X(0x1e)) + L(f"move    {X(0x2c)},a", "neg     a", f"move    a,{X(0x1b)}",
          "lua     (r7+$28),r1", "lua     (r1+$28),r1", f"move    {X(0x3d)},a", "add     #>$400000,a", "move    a1,x0",
          "move    x0,a", "bsr     pbvp"))
    # one copy of each voice's call: the first call runs voice 1 then voice 2 (pbv1 asks again), later calls one in turn
    s += L(f"move    {X(0x22)},a", "tst     a", "beq     pbva", f"move    {X(0x63)},a", "tst     a", "bne     pbv2", "move    #>$1,x0",
           f"move    x0,{X(0x63)}")
    s += "pbva:\n" + v1 + L(f"move    {X(0x22)},a", "tst     a", "bne     pbv9", "bra     pbv1")
    s += "pbv2:\n" + L("clr     a", f"move    a,{X(0x63)}")
    s += "pbv1:\n" + v2
    s += "pbv9:\n" + r1_on()
    s += "; GLID: the lower half glides by g = (c0 - GLID c1)^32 a call (1 at 0: at once); the upper half is at once, and a\n"
    s += "; trig (this full call is the frame's last: under a split, the one starting at the trig) starts the dive at\n"
    s += "; q/4 = min(2 GLID - 1/2, QMAX), falling by k = (c0' - GLID c1')^4 a call; squared as mpy x0,y1\n"
    s += knob_low(0xd, "x0") + L("move    x0,a", "cmp     #>$400000,a", "bge     pbg1", f"move    #>{h(R.GL_C1)},y1",
                                 f"move    #>{h(R.GL_C0)},b", "mac     -x0,y1,b")
    s += L(f"do      #{R.GL_M},>pbgq", "move    b,x0", "move    b,y1", "mpy     x0,y1,b") + "pbgq:\n"
    s += L("move    #>$7fffff,x0", "tst     a", "teq     x0,b", f"move    b,{X(0x25)}",
           f"move    #>{h(R.QUARTER)},x0", f"move    x0,{X(0x08)}", "bra     pbdq")
    s += "pbg1:\n" + L("move    #>$7fffff,x1", f"move    x1,{X(0x25)}", "move    x:(r6+$12),b", f"and     #>{h(R.TRIG)},b",
                      "beq     pbg2", f"move    #>{h(R.DV_C1)},y1", f"move    #>{h(R.DV_C0)},b", "mac     -x0,y1,b")
    s += L(f"do      #{R.DV_M},>pbgk", "move    b,x0", "move    b,y1", "mpy     x0,y1,b") + "pbgk:\n"
    s += L(f"move    b,{X(0x3c)}", "asl     a", "sub     #>$400000,a", f"move    #>{h(R.QMAX)},y0", "cmp     y0,a", "tgt     y0,a",
           f"move    a,{X(0x08)}", "bra     pbdw")
    s += "; the dive falls: q/4 - k q/4, no lower than 1/4 (QUARTER, where it lands exactly)\n"
    s += "pbg2:\n" + L(f"move    {X(0x08)},x0", f"move    {X(0x3c)},y1", "move    x0,b", "mac     -x0,y1,b",
                      f"move    #>{h(R.QUARTER)},x0", "cmp     x0,b", "tlt     x0,b", f"move    b,{X(0x08)}")
    s += "pbg9:\n"
    s += "; the steps' targets: s' = 1/4 + q (s' - 1/4) while the dive lasts, else s' as it is\n"
    s += L(f"move    {X(0x08)},a", f"cmp     #>{h(R.QUARTER)},a", "bne     pbdw")
    s += "pbdq:\n"
    for v in (0x40, 0x50):
        s += L(f"move    {X(v + 0x21)},x0", f"move    x0,{X(v + 11)}")
    s += L("bra     pbdv")
    s += "pbdw:\n"
    for v in (0x40, 0x50):
        s += L(f"move    {X(v + 0x21)},a", f"sub     #>{h(R.QUARTER)},a", "move    a,x0", f"move    {X(0x08)},y1", "mpy     x0,y1,a",
               "asl     #2,a,a", f"add     #>{h(R.QUARTER)},a", f"move    a,{X(v + 11)}")
    s += "pbdv:\n"
    return s


def quiet_and_targets():
    s = "; quiet: the last call's input silent and its wet faint, and no freeze (F 0): no feedback, TONE's states cleared\n"
    s += L("clr     b", f"move    {X(0x18)},a", "tst     a", "bne     pbq1", f"move    {X(0x19)},a", f"cmp     #>{h(R.QUIET)},a", "bge     pbq1",
           f"move    {X(0x12)},a", "tst     a", "bne     pbq1", "move    #>$1,b")
    s += "pbq1:\n" + L(f"move    b1,{X(0x26)}", "clr     a", f"move    a,{X(0x18)}", f"move    a,{X(0x19)}", "tst     b",
                      "beq     pbq2", f"move    a,{X(0x0d)}", f"move    a,{X(0x0e)}")
    s += "pbq2:\n"
    s += "; the freeze F: up 1/256 a call while FDBK is 127 and no MODE change is pending, else down; the input's gain 1/2 - F\n"
    s += L(f"move    {X(0x12)},b", f"move    #>{h(R.FSTEP)},x0", "move    x:(r6+$4),a", "and     #>$7fffff,a",
           "cmp     #>$7f0000,a", "blt     pbz1", f"move    {X(0x21)},a", "tst     a", "bne     pbz1", "add     x0,b",
           "move    #>$400000,x0", "cmp     x0,b", "tgt     x0,b", "bra     pbz2")
    s += "pbz1:\n" + L("sub     x0,b", "clr     a", "tst     b", "tlt     a,b")
    s += "pbz2:\n" + L(f"move    b1,{X(0x12)}", "move    #>$400000,a", "sub     b,a", f"move    a1,{X(0x24)}")
    s += "; FDBK x 0.75 x (1 - VOC2 / 2), less by the freeze's hold H = 2F (the ring's own frames come in by H); none when\n"
    s += "; quiet or a MODE change is pending; TONE's k = k0 + kd t^2; WIDE's gains\n"
    s += knob(0x3, 0x7fffff, "x1") + L("move    #>$7fffff,a", "move    x1,b", "asr     b", "sub     b,a", f"move    a,{X(0x1c)}")
    s += knob(0x4, 0x7fffff, "x0") + L(f"move    #>{h(R.FB_MAX)},y1", "mpy     x0,y1,a", "move    a,x0", f"move    {X(0x1c)},y1",
                                         "mpy     x0,y1,a", f"move    a,{X(0x1b)}", f"move    {X(0x12)},b", "asl     b",
                                         f"move    b,{X(0x33)}", "tst     b", "beq     pbz3", f"move    {X(0x1b)},x0",
                                         f"move    {X(0x33)},y1", "mpy     x0,y1,b", f"move    {X(0x1b)},a", "sub     b,a")
    s += "pbz3:\n" + L(f"move    {X(0x26)},b", f"move    {X(0x21)},x0", "or      x0,b", "move    #>0,y0",
                                         "tne     y0,a", f"move    a,{X(0x15)}")
    s += knob_low(0xc, "x0") + L("move    x0,y1", "mpy     x0,y1,a", "move    a,x0", f"move    #>{h(R.TONE_KD)},y1",
                                 "mpy     x0,y1,a", f"add     #>{h(R.TONE_K0)},a", f"move    a,{X(0x0c)}")
    s += knob(0xd, 0x7f0000, "x0") + L("move    #>$7fffff,a", "sub     x0,a", f"move    a,{X(0x16)}", f"move    a,{X(0x17)}")
    s += L("move    x1,x0", f"move    x0,{X(0x13)}", f"move    {X(0x17)},y1", "mpy     x0,y1,a", f"move    a,{X(0x14)}")  # VOC2, still in x1
    s += "; MIX (127 and above: 1): the wet's D = 2m - m^2, the dry's K - 1 = -(m^2 + 2m below an LSB); the wet's level\n"
    s += knob(0x5, 0x7fffff, "x0") + L("move    x0,a", "cmp     #>$7f0000,a", "move    #>$7fffff,y1", "tge     y1,a",
                                         "move    a1,x0", "move    x0,y1", "mpy     x0,y1,b", "asl     a", "sub     b,a",
                                         f"move    a,{X(0x1d)}", f"move    #>{h(R.TOP)},y1", "mac     x0,y1,b", "tfr     b,a", "neg     a",
                                         f"move    a,{X(0x1e)}", "move    #>$7fffff,a", f"move    {X(0x21)},b", "tst     b",
                                         "move    #>0,y0", "tne     y0,a", f"move    a1,{X(0x1f)}")
    s += knob_low(0xe, "x0") + L(f"move    #>{h(R.DLY_K)},y1", "mpy     x0,y1,a", "asr     #2,a,a", "move    a1,b", "asr     #8,b,b",
                                 f"move    {X(0x38)},a", f"add     #>{h(R.DMIN)},a", "move    b1,x0", "add     x0,a",
                                 f"move    a1,{X(0x3e)}")
    s += "; the first call starts the steps, the wet's level and voice 2's delay on their targets; later the steps glide at\n"
    s += "; GLID's rate and the level a 16th of the way a call\n"
    s += L(f"move    {X(0x22)},a", "tst     a", "bne     pbs1")
    for src, dst in ((0x4b, 0x42), (0x5b, 0x52), (0x1f, 0x11), (0x3e, 0x5c)):
        s += L(f"move    {X(src)},x0", f"move    x0,{X(dst)}")
    s += L("bra     pbs2")
    s += "pbs1:\n"
    for run, tgt in ((0x42, 0x4b), (0x52, 0x5b)):
        s += L(f"move    {X(run)},a", f"move    {X(tgt)},b", "sub     a,b", "move    b,x0", f"move    {X(0x25)},y1",
               "mac     x0,y1,a", f"move    a,{X(run)}")
    s += L(f"move    {X(0x1f)},a", f"move    {X(0x11)},x0", "sub     x0,a", "asr     #4,a,a", "add     x0,a", f"move    a,{X(0x11)}")
    s += "pbs2:\n"
    s += "; the runs' steps: a 16th of the way a sample; the cut's step of 0 (under 16 LSB away) lands it on its target\n"
    s += L(f"move    {X(0x1d)},x0", f"move    {X(0x11)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1d)}")
    s += L(f"move    {X(0x1d)},a", f"move    {X(0x0f)},x0", "sub     x0,a", "asr     #4,a,a", f"move    a1,{X(0x10)}")
    s += L(f"move    {X(0x1e)},a", f"move    {X(0x06)},x0", "sub     x0,a", "asr     #4,a,a", "move    a1,x0",
           f"move    x0,{X(0x07)}", "move    x0,b", "tst     b", "bne     pbr2", f"move    {X(0x1e)},x0", f"move    x0,{X(0x06)}")
    s += "pbr2:\n"
    s += "; voice 1's delay base: DMIN + K (voice 2's slides to its target a sample a sample in the loop)\n"
    s += L(f"move    {X(0x38)},a", f"add     #>{h(R.DMIN)},a", f"move    a1,{X(0x4c)}")
    s += "; the splice: each voice's silent head tries one more offset (or the window changes); not on the first call\n"
    # r1 is still r7 + $3f here: one up, voice 1
    s += r1_off() + L(f"move    {X(0x22)},a", "tst     a", "beq     pbsy", "lua     (r1+1),r1", "move    #>$10,n3",
           "move    #>$10,n1", "move    #>$10,n5", "bsr     pbss", "move    (r1)+n1", "bsr     pbss",
           "move    (r1)-n1")
    s += "pbsy:\n" + L("move    #>$1,x0", f"move    x0,{X(0x22)}", "bsr     pbpp")
    return s


def sample_loop():
    s = "; The sample loop (r1 = r7 + $3f and linear: a light call comes here straight from proc)\n" + "pblp:\n" + r1_on()
    s += L("move    #>$ffffff,m1", "move    #>$1,n0", "move    #>$2,n5", "do      n7,>pbsl")
    for r in R.RUNS:
        s += L(f"move    {X(r)},a", f"move    {X(r + 1)},x0", "add     x0,a", f"move    a,{X(r)}")
    s += "; the frame; the call's input OR'd (nonzero: something came in)\n"
    s += L("move    x:(r0),x1", "move    x:(r0+n0),y0", f"move    x1,{X(0x28)}", f"move    y0,{X(0x29)}", f"move    {X(0x18)},a",
           "or      x1,a", "or      y0,a", f"move    a1,{X(0x18)}")
    s += "; the two voices (each returns b = L, a = R)\n"
    s += voice(0x40) + L(f"move    b,{X(0x2a)}", f"move    a,{X(0x2b)}")
    s += "; voice 2's delay slides a sample a sample toward its target; + the write frame, its heads' base\n"
    s += L(f"move    {X(0x5c)},b", f"move    {X(0x3e)},x0", "clr     a", "move    #>$1,y0", "move    #>$ffffff,y1", "cmp     x0,b",
           "tlt     y0,a", "tgt     y1,a", "add     a,b", f"move    b1,{X(0x5c)}", f"move    {X(0x02)},x0", "add     x0,b",
           f"move    b1,{X(0x5a)}")
    s += voice(0x50)
    s += "; the wet: voice 1 + voice 2 x VOC2 x WIDE ($14, a call), WIDE's gains; voice 2 straight from b and a\n"
    s += L("move    a,x1", "move    b,x0", f"move    {X(0x14)},y1", f"move    {X(0x2a)},b", "mac     x0,y1,b", f"move    b,{X(0x2a)}",
           f"move    {X(0x2b)},x0", f"move    {X(0x16)},y1", "mpy     x0,y1,a", "move    x1,x0", f"move    {X(0x13)},y1",
           "mac     x0,y1,a", f"move    a,{X(0x2b)}")
    s += "; TONE: t += k (w - t)\n"
    s += L(f"move    {X(0x0d)},a", f"move    {X(0x2a)},b", "sub     a,b", "move    b,x0", f"move    {X(0x0c)},y1",
           "mac     x0,y1,a", f"move    a,{X(0x0d)}", f"move    {X(0x0e)},a", f"move    {X(0x2b)},b", "sub     a,b", "move    b,x0",
           "mac     x0,y1,a", f"move    a,{X(0x0e)}")
    s += L(f"move    {X(0x0d)},a", "abs     a", f"move    {X(0x19)},b", "cmp     a,b", "tlt     a,b", f"move    {X(0x0e)},a",
           "abs     a", "cmp     a,b", "tlt     a,b", f"move    b,{X(0x19)}")
    s += "; the ring: the input x its gain (1/2, less as it freezes) + what the frame holds x H (the freeze's hold) + the\n"
    s += "; wet x the feedback, rounded, at the write frame; frames 0-31 also into the guard. The input is read again from\n"
    s += "; x:(r0) (not yet advanced), the frame's held words from y:(r5) in parallel\n"
    s += L(f"move    {X(0x02)},a", "asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5", f"add     #>{R.GUARD},a",
           f"move    {X(0x37)},b", "cmp     a,b             x:(r0),x0", "tgt     a,b", "move    b1,r4",
           f"move    {X(0x24)},y1", "mpy     x0,y1,a         y:(r5),x0", f"move    {X(0x33)},y1", "mac     x0,y1,a",
           f"move    {X(0x0d)},x0", f"move    {X(0x15)},y1", "macr    x0,y1,a", "move    a,y:(r5)+", "move    a,y:(r4)+",
           f"move    {X(0x0e)},x0", "mpy     x0,y1,a         y:(r5),x0", f"move    {X(0x33)},y1",
           "mac     x0,y1,a         x:(r0+n0),x0", f"move    {X(0x24)},y1", "macr    x0,y1,a",
           "move    a,y:(r5)", "move    a,y:(r4)", f"move    {X(0x02)},a", "sub     #>$000001,a", f"move    #>{R.N - 1},x0", "tlt     x0,a",
           f"move    a1,{X(0x02)}")
    s += "; MIX: the wet (x2, two macs) x D x the wet's level ($0f) + the dry + the dry x (K - 1) ($06)\n"
    s += L(f"move    {X(0x0f)},y1", f"move    {X(0x0f)},x1", f"move    {X(0x06)},y0")
    s += L(f"move    {X(0x0d)},x0", "mpy     x0,y1,a", "mac     x0,y1,a", f"move    {X(0x28)},x0", "add     x0,a", "move    y0,y1",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += L(f"move    {X(0x29)},x0", "mpy     x0,y1,a", "add     x0,a", f"move    {X(0x0e)},x0", "move    x1,y1", "mac     x0,y1,a",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += "pbsl:\n" + L("nop", "rts") + r1_off()
    return s


def voice(v):
    """One voice, inline, at block v: the phase (+ the call's step x Lr, rounded, $v+d), the write frame + its base, the
    crossfade, two heads; out b = L, a = R. Head A's whole frames (x1) and fraction serve head B too: its phase is
    half a cycle on and L a power of two, so its fraction is the same and its whole is A's xor L/2 ($v+e)."""
    s = L(f"move    {X(v)},a", f"move    {X(v + 13)},x0", "add     x0,a", "and     #>$7fffff,a", f"move    a1,{X(v)}")
    # voice 1's delay base is a call's constant, so its heads add the write frame to $4a/$62; voice 2's base + the write
    # frame ($5a) comes from its slide
    head_a = (X(0x02), X(0x4a)) if v == 0x40 else (X(v + 10), X(v + 3))
    head_b = (X(0x02), X(0x62)) if v == 0x40 else (X(v + 10), X(v + 4))
    s += gain("a1")
    s += L(f"move    a,{X(0x2e)}", f"move    {X(v)},x0")
    s += "; head A: mpy by L puts the whole frames in a1 and twice the fraction in a0\n"
    s += L(f"move    {X(v + 1)},y1", "mpy     x0,y1,a", "move    a0,b", "lsr     b", "move    b1,y1", "move    a1,x1",
           f"move    {head_a[0]},b", "add     x1,b", f"move    {head_a[1]},x0", "add     x0,b")
    s += wrap("b", "a")
    s += L("asl     b", f"move    {X(0x00)},x0", "add     x0,b", "move    b1,r5")
    s += interp()
    s += L("move    b,x0", "move    y1,b", f"move    {X(0x2e)},y1", "mpy     x0,y1,a", f"move    a,{X(0x31)}", "move    y0,x0",
           "mpy     x0,y1,a", f"move    a,{X(0x30)}")
    s += "; head B\n"
    s += L("move    b,y1", f"move    {X(v + 14)},a", "eor     x1,a", f"move    {head_b[0]},x0", "add     x0,a",
           f"move    {head_b[1]},x0", "add     x0,a")
    s += wrap("a", "b")
    s += L("asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5")
    s += interp()
    s += L("move    #>$7fffff,a", f"move    {X(0x2e)},x0", "sub     x0,a", "move    a,y1", "move    b,x0", f"move    {X(0x31)},a",
           "mac     x0,y1,a", "move    y0,x0", f"move    {X(0x30)},b", "mac     x0,y1,b")
    return s


def rewindow():
    """Inline in pbss (r1 = the voice): while one head plays alone (with a margin) and the other is silent, the window
    halves or doubles toward the one the pitch asks for ($v+f). The phase keeps its high bits and its low bits are
    doubled (half the window) or halved (double), so the playing head's fraction stays exact; its whole frames change by
    whole - whole', which its offset takes; the silent head's offset is 0 and its search starts again. An upward voice
    doubles only once its playing head is past 2C. $2a the playing head (1 A, 2 B), $2b its phase, $2c its offset, $2d
    the new phase, $2e the new window, $31 1 when doubling."""
    s = "; the window: toward the one the pitch asks for, while one head plays alone\n"
    s += L("move    x:(r1+15),a", "move    x:(r1+1),x0", "cmp     x0,a", "beq     pbwz", f"move    {X(0x28)},a",
           "sub     #>$400000,a", "abs     a", f"move    {X(0x3a)},x0", "move    #>$1,b", f"move    {X(0x28)},y0", "cmp     x0,a",
           "ble     pbw1", "add     x0,a", "sub     #>$400000,a", "tst     a", "blt     pbwz", "move    #>$2,b", f"move    {X(0x29)},y0")
    s += "pbw1:\n" + L(f"move    b1,{X(0x2a)}", f"move    y0,{X(0x2b)}", "cmp     #>$000001,b", "move    x:(r1+3),a",
                      "move    x:(r1+4),x0", "tne     x0,a", f"move    a1,{X(0x2c)}", "abs     a", f"move    {X(0x38)},x0", "cmp     x0,a",
                      "bgt     pbwz", "move    x:(r1+15),a", "move    x:(r1+1),x0", "cmp     x0,a", "ble     pbw2",
                      "move    x:(r1+2),b", "tst     b", "bge     pbw3", f"move    {X(0x2b)},a", f"move    {X(0x3b)},x0", "cmp     x0,a",
                      "bgt     pbwz")
    s += "; double: the low bits (under 2^23 / L) halved\n"
    s += "pbw3:\n" + L("move    #>$1,x0", f"move    x0,{X(0x31)}", "move    x:(r1+$20),a", "asr     #2,a,a", "sub     #>$000001,a",
                      "move    a1,x0", f"move    {X(0x28)},a", "and     x0,a", "move    a1,y0", f"move    {X(0x28)},b", "sub     y0,b",
                      "lsr     a", "move    a1,x0", "add     x0,b", "move    x:(r1+1),a", "asl     a", "bra     pbw4")
    s += "; halve: the low bits (under 2^24 / L) doubled\n"
    s += "pbw2:\n" + L("clr     a", f"move    a,{X(0x31)}", "move    x:(r1+$20),a", "asr     a", "sub     #>$000001,a", "move    a1,x0",
                      f"move    {X(0x28)},a", "and     x0,a", "move    a1,y0", f"move    {X(0x28)},b", "sub     y0,b",
                      f"move    {X(0x28)},a", "asl     a", "and     x0,a", "move    a1,x0", "add     x0,b", "move    x:(r1+1),a",
                      "asr     a")
    s += "; the playing head's offset takes whole - whole' (B's wholes are A's xor half the window)\n"
    s += "pbw4:\n" + L(f"move    a1,{X(0x2e)}", f"move    b1,{X(0x2d)}", f"move    {X(0x28)},x0", "move    x:(r1+1),y1",
                      "mpy     x0,y1,a", "move    a1,x1", f"move    {X(0x2d)},x0", f"move    {X(0x2e)},y1", "mpy     x0,y1,b",
                      "move    b1,y0", f"move    {X(0x2a)},a", "cmp     #>$000002,a", "bne     pbw5", "move    x:(r1+14),a",
                      "eor     x1,a", "move    a1,x1", f"move    {X(0x2e)},a", "lsr     a", "move    y0,x0", "eor     x0,a",
                      "move    a1,y0")
    s += "pbw5:\n" + L(f"move    {X(0x2c)},a", "add     x1,a", "sub     y0,a", "move    a1,x1", "clr     b", f"move    {X(0x2a)},a",
                      "cmp     #>$000001,a", "beq     pbw6", "move    x1,x:(r1+4)", "move    b1,x:(r1+3)", "move    #>$1,x0", "bra     pbw7")
    s += "pbw6:\n" + L("move    x1,x:(r1+3)", "move    b1,x:(r1+4)", "move    #>$2,x0")
    s += "pbw7:\n" + L("move    x0,x:(r1+6)", "move    b1,x:(r1+7)", "move    #>$7fffff,x0", "move    x0,x:(r1+9)",
                      f"move    {X(0x2d)},x0", "move    x0,x:(r1)", "move    x0,x:(r1+5)", f"move    x0,{X(0x28)}", "move    x0,a",
                      "add     #>$400000,a", "and     #>$7fffff,a", f"move    a1,{X(0x29)}", f"move    {X(0x2e)},a",
                      "move    a1,x:(r1+1)", "asr     a", "move    a1,x:(r1+14)", "move    x:(r1+$20),a", f"move    {X(0x31)},b",
                      "tst     b", "beq     pbw8", "asr     a", "bra     pbw9")
    s += "pbw8:\n" + L("asl     a")
    s += "pbw9:\n" + L("move    a1,x:(r1+$20)", "bra     pbsz")
    s += "pbwz:\n"
    return s


def search():
    s = "; The splice for the voice at r1: a head wrapping starts its search from offset 0; while it stays silent each call\n"
    s += "; tries more offsets, each scored by four words 8 frames apart against the playing head, and keeps the best\n"
    s += "pbss:\n" + L("move    x:(r1),a", f"move    a1,{X(0x28)}", "add     #>$400000,a", "and     #>$7fffff,a",
                      f"move    a1,{X(0x29)}", "move    x:(r1+5),x0", f"move    {X(0x28)},a", "sub     x0,a", "abs     a",
                      "cmp     #>$400000,a", "ble     pbsa", "move    #>$1,b", "bra     pbsb")
    s += "pbsa:\n" + L("move    x:(r1+5),a", "add     #>$400000,a", "and     #>$7fffff,a", "move    a1,x0",
                      f"move    {X(0x29)},a", "sub     x0,a", "abs     a", "cmp     #>$400000,a", "ble     pbsc",
                      "move    #>$2,b")
    s += "pbsb:\n" + L("move    b1,x:(r1+6)", "clr     a", "move    a1,x:(r1+7)", "move    #>$7fffff,x0", "move    x0,x:(r1+9)",
                      "cmp     #>$000001,b", "bne     pbsj", "move    a1,x:(r1+3)", "bra     pbsc")
    s += "pbsj:\n" + L("move    a1,x:(r1+4)")
    s += "pbsc:\n" + L(f"move    {X(0x28)},x0", "move    x0,x:(r1+5)")
    s += rewindow()
    s += "; still silent? A while |pa - 1/2| >= 1/2 - C, B while 1/2 - |pa - 1/2| >= 1/2 - C ($3f holds 1/2 - C)\n"
    s += L("move    x:(r1+6),b", "tst     b", "beq     pbsz", f"move    {X(0x28)},a", "sub     #>$400000,a", "abs     a",
           "cmp     #>$000001,b", "beq     pbsk", "neg     a", "add     #>$400000,a")
    s += "pbsk:\n" + L(f"move    {X(0x3f)},x0", "cmp     x0,a", "bge     pbsd", "clr     a", "move    a,x:(r1+6)", "bra     pbsz")
    s += "pbsd:\n"
    s += "; me and the other head's phases, the other's offset; the playing head's word and the base of the candidates\n"
    s += L(f"move    {X(0x28)},x0", f"move    {X(0x29)},x1", "move    x:(r1+3),y0", "move    x:(r1+4),y1", "move    x:(r1+6),b",
           "cmp     #>$000001,b", "move    x1,a", "teq     x0,a", f"move    a1,{X(0x2d)}", "move    x0,b", "teq     x1,b",
           "move    y0,a", "teq     y1,a", f"move    a1,{X(0x2f)}", f"move    {X(0x02)},a",
           "move    x:(r1+12),x0", "add     x0,a", f"move    a1,{X(0x30)}", "move    b1,x0", "move    x:(r1+1),y1",
           "mpy     x0,y1,a", "move    a1,x0", f"move    {X(0x30)},a", "add     x0,a", f"move    {X(0x2f)},x0",
           "add     x0,a")
    s += wrap("a", "b")
    s += L("asl     a", f"move    {X(0x00)},x0", "add     x0,a", f"move    a1,{X(0x31)}", f"move    {X(0x2d)},x0",
           "mpy     x0,y1,a", "move    a1,x0", f"move    {X(0x30)},a", "add     x0,a",
           f"move    a1,{X(0x32)}")
    s += L("move    x:(r1+7),a", f"move    {X(0x38)},x0", "cmp     x0,a", "ble     pbsg", "clr     a", "move    a,x:(r1+6)",
           "bra     pbsn")
    s += "pbsg:\n" + L(f"move    {X(0x32)},b", "move    x:(r1+7),x0", "add     x0,b")
    s += wrap("b", "a")
    s += L("asl     b", f"move    {X(0x00)},x0", "add     x0,b", "move    b1,r3", f"move    {X(0x31)},r5", "clr     b")
    s += L("do      #4,>pbse", "move    y:(r5)+n5,a", "move    y:(r3)+n3,x0", "sub     x0,a", "abs     a", "add     a,b") + "pbse:\n"
    s += L("move    b,x0", "move    x:(r1+9),a", "cmp     x0,a", "ble     pbsh", "move    x0,x:(r1+9)", "move    x:(r1+7),x0",
           "move    x0,x:(r1+8)", "move    x:(r1+6),a", "cmp     #>$000001,a", "bne     pbsi", "move    x0,x:(r1+3)",
           "bra     pbsh")
    s += "pbsi:\n" + L("move    x0,x:(r1+4)")
    s += "pbsh:\n" + L(f"move    {X(0x39)},x0", "move    x:(r1+7),a", "neg     a", "tfr     a,b", "add     x0,b", "tst     a", "tge     b,a",
                      "move    a1,x:(r1+7)")
    s += "pbsn:\n"
    s += "pbsz:\n" + L("rts")
    return s


def modes():
    s = "; The mode asked for ($27): the crossfade, K, the search's step, the window's limits and the three windows; both\n"
    s += "; voices on the mode's middle window; offsets and searches clear\n"
    s += "pbmd:\n" + r1_on() + L(f"move    {X(0x27)},a", f"move    a1,{X(0x20)}", "clr     b", f"move    b,{X(0x43)}", f"move    b,{X(0x44)}",
                      f"move    b,{X(0x46)}", f"move    b,{X(0x53)}", f"move    b,{X(0x54)}", f"move    b,{X(0x56)}", "move    #>$010000,x0",
                      "cmp     x0,a", "beq     pbd1", "move    #>$020000,x0", "cmp     x0,a", "beq     pbd2")

    # Each mode writes its own words; the words SMTH and TIGHT share are written once (pbd3), and every mode leaves its
    # middle window in x1, its up window in y0 and 2^25 / the middle window in y1 for the tail (pbd9), which writes the
    # words made from them and the start phase P0. The same values land in the same words as one table a mode did.
    def own(m):
        mm, k, st, c, hwm, twoc, ls, lm, lu = R.MODES[m]
        for w in (ls, lm, lu):
            assert w & (w - 1) == 0      # L a power of two: whole(p + 1/2) = whole(p) xor L/2
        return ({0x0b: mm, 0x38: k, 0x39: st, 0x3f: R.HALF - c, 0x3a: hwm, 0x3b: twoc, 0x09: ls},
                (lm, lu, (1 << 25) // lm))

    def words(vals):
        return "".join(L(f"move    #>{h(v)},x0", f"move    x0,{X(off)}") for off, v in vals.items())

    def regs(r):
        lm, lu, inv = r
        return L(f"move    #>{h(lm)},x1", "move    x1,y0" if lu == lm else f"move    #>{h(lu)},y0", f"move    #>{h(inv)},y1")
    (w0, r0), (w1, r1), (w2, r2) = own(0), own(1), own(2)
    both = {off: v for off, v in w0.items() if w1[off] == v}
    s += words({o: v for o, v in w0.items() if o not in both}) + regs(r0) + L("bra     pbd3")
    s += "pbd1:\n" + words({o: v for o, v in w1.items() if o not in both}) + regs(r1)
    s += "pbd3:\n" + words(both) + L("bra     pbd9")
    s += "pbd2:\n" + words(w2) + regs(r2)
    s += "pbd9:\n" + L(f"move    x1,{X(0x0a)}", f"move    y0,{X(0x23)}")
    for off in (0x41, 0x51, 0x4f, 0x5f):
        s += L(f"move    x1,{X(off)}")
    s += L("move    x1,a", "asr     a", f"move    a1,{X(0x4e)}", f"move    a1,{X(0x5e)}", f"move    y1,{X(0x60)}", f"move    y1,{X(0x70)}",
           f"move    #>{h(R.P0)},x0")
    for off in (0x40, 0x45, 0x50, 0x55):
        s += L(f"move    x0,{X(off)}")
    s += phase_steps()
    return s


def phase_steps():
    """Each voice's step x Lr a sample, rounded to 24 bits at $v+d, and voice 1's heads' delay bases + offsets ($4a A, $62 B):
    at the end of a full call (the steps, the base, the windows and the splice's offsets set) and when MODE sets them."""
    s = "; each voice's phase step x Lr and voice 1's heads' bases, for the loop (falls through from pbmd)\n"
    s += "pbpp:\n" + r1_on()
    for v in (0x40, 0x50):
        s += L(f"move    {X(v + 0x20)},y1", "clr     a", "move    #>$800000,a0", f"move    {X(v + 2)},x0", "mac     x0,y1,a",
               f"move    a1,{X(v + 13)}")
    s += L(f"move    {X(0x4c)},a", f"move    {X(0x4c)},b", f"move    {X(0x43)},x0", "add     x0,a", f"move    {X(0x44)},x0",
           "add     x0,b", f"move    a1,{X(0x4a)}", f"move    b1,{X(0x62)}")
    return s + L("rts") + r1_off()


def proc():
    s = "proc:\n" + L(f"move    {X(0x01)},a", "tst     a", "beq     pbzz")
    s += clear_chunk()
    s += L("move    #>$ffffff,m4", "move    #>$ffffff,m5")
    s += full_call() + pitch() + quiet_and_targets() + sample_loop()
    return s


def main():
    src = (HEADER + init() + proc() + search() + pitch_sub() + modes() + "pbzz:\n" + L("rts"))
    (HERE / "engine.asm").write_text(src)
    print("wrote engine.asm,", src.count("\n"), "lines")


if __name__ == "__main__":
    main()
