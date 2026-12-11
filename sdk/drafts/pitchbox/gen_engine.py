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
; polynomial, one voice a full call in turn; each step moves 1/4 of the way to
; its target a full call (about 4 ms). JUMP: every call keeps a rising edge of
; the trig bit (r6+$12 bit 15, not yet confirmed on a unit); a full call takes
; it when {R.MINI} full calls have passed since the last one taken: {R.LFSR_STEPS} steps of
; an LFSR, and under the zone's chance voice 1's ratio is multiplied by an
; interval of the zone's set (its mirror, entry xor 4, where it would pass 25
; semitones; a later PTCH change folds an octave back), else voice 1 returns
; to PTCH. DTUN detunes the voices apart, drifting. DLY2 delays voice 2 up to 100 ms (sliding a sample a sample).
; Voice 2 is scaled by VOC2; WIDE turns voice 1 left and voice 2 right. The
; wet passes TONE's one-pole low-pass, is fed back into the ring at FDBK (at
; most 0.85) and crossfaded with the dry by MIX (D = m (2 - m), the dry's
; gain less one -m^2). FDBK 127 freezes: the input fades out of the ring and
; the feedback rises to 0.999 (1 - v + v^2 / 2). A MODE change fades the wet
; out and swaps once nearly silent. A call after a silent one whose wet stayed
; faint clears the feedback and TONE's states. The first {R.R // R.CLEAR + 1}
; calls clear the ring, {R.CLEAR} words each, the frames passing dry. A call
; ending short of the block only plays, but never two in a row.
;
; Knobs (value<<16): PTCH r6+0 (0-24), FINE r6+1, INTV r6+2 (0-24), VOC2 r6+3,
; FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; WIDE slot 8 (r6+$d bits 16-23), JUMP slot 9, DTUN slot 10 (r6+$e bits
; 16-23), DLY2 slot 11 (bits 8-15).
;
; State (X, offsets from r7; init clears $00..${R.STATE - 1:02x}): see reference.py,
; except what the engine keeps in its own form: $3f 1/2 - C, $14 VOC2 x
; WIDE's gain (a call), $v+d each voice's step x Lr (rounded), $4a/$62 voice
; 1's base + head A's and B's offsets, $5a voice 2's base + the write frame.
; Every product is the signed mpy/mac x0,y1 form; labels are pb and two
; characters.
; CYCLES_FORWARD_BRANCHES
"""


def init():
    s = "init:\n" + L("clr     a", "move    r7,r5", "move    #>$ffffff,m5", f"do      #{R.STATE},>pbi0", "move    a,x:(r5)+")
    s += "pbi0:\n" + L("nop", f"move    #>{h(R.SEED)},x0", f"move    x0,{X(0x25)}", f"move    #>{h(R.QUARTER)},x0",
                      f"move    x0,{X(0x08)}", "move    x:>$213,r4", "move    #>$ffffff,m4", "nop", "move    x:(r4),x0",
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
           f"move    a1,{X(0x27)}", f"move    {X(0x22)},a", "tst     a", "bne     pbm1", "bsr     pbmd", "clr     a",
           f"move    a,{X(0x21)}", "bra     pbm9")
    s += "pbm1:\n" + L(f"move    {X(0x21)},a", "tst     a", "beq     pbm2", f"move    {X(0x11)},a", "cmp     #>$001000,a", "bge     pbm9", "bsr     pbmd", "clr     a", f"move    a,{X(0x21)}", "bra     pbm9")
    s += "pbm2:\n" + L(f"move    {X(0x27)},a", f"move    {X(0x20)},x0", "cmp     x0,a", "beq     pbm9", "move    #>$1,x0",
                      f"move    x0,{X(0x21)}")
    s += "pbm9:\n"
    return s


def interp():
    """The frame at r5 and the one older, interpolated by y1 (n5 = 2): l0, l1, then r0, r1; out y0 = L, a = R."""
    return L("move    y:(r5)+n5,a", "move    y:(r5)-,b", "sub     a,b", "move    b,x0", "mac     x0,y1,a", "move    a,y0",
             "move    y:(r5)+n5,a", "move    y:(r5),b", "sub     a,b", "move    b,x0", "mac     x0,y1,a")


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
           f"move    b1,{X(0x34)}", "tst     b", "bne     pbfu", f"move    y0,{X(0x35)}", "clr     a", f"move    a,{X(0x10)}",
           f"move    a,{X(0x07)}")
    s += "; a light call keeps the trig bit (r6+$12 bit 15; dsp_host's, not yet confirmed on a unit) for the next full call\n"
    s += L(f"move    {X(0x64)},x0", "move    x:(r6+$12),a", f"and     #>{h(R.TRIG)},a", "or      x0,a", f"move    a1,{X(0x64)}",
           "bra     pblp")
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
    v1 = (knob(0x0, 0x7fffff, "x0") + L(f"move    x0,{X(0x1e)}", f"move    {X(0x2c)},x0", f"move    x0,{X(0x1b)}", "move    r7,r1",
          "move    #>$40,n1", "move    (r1)+n1", f"move    {X(0x3d)},a", "bsr     pbvp"))
    v2 = (knob(0x2, 0x7fffff, "x0") + L(f"move    x0,{X(0x1e)}", f"move    {X(0x2c)},a", "neg     a", f"move    a,{X(0x1b)}",
          "move    r7,r1", "move    #>$50,n1", "move    (r1)+n1", f"move    {X(0x3d)},a", "add     #>$400000,a", "move    a1,x0",
          "move    x0,a", "bsr     pbvp"))
    s += L(f"move    {X(0x22)},a", "tst     a", "bne     pbv1") + v1 + v2 + L("bra     pbv9")
    s += "pbv1:\n" + L(f"move    {X(0x63)},a", "tst     a", "bne     pbv2", "move    #>$1,x0", f"move    x0,{X(0x63)}") + v1 + L("bra     pbv9")
    s += "pbv2:\n" + L("clr     a", f"move    a,{X(0x63)}") + v2
    s += "pbv9:\n"
    s += jump()
    return s


def jump():
    """JUMP, a full call (reference.Model.jump), then the steps' targets: voice 2's as it is, voice 1's times the jump's q
    (q/4 in $08), folded an octave back past +-25 semitones."""
    lo = [v << 16 for v in R.JUMP_LO]
    s = "; JUMP: its word in x1 for the call; the count to the next trig allowed falls\n"
    s += L("move    x:(r6+$d),a", "and     #>$007f00,a", "asl     #8,a,a", "move    a1,x1",
           f"move    {X(0x3c)},a", "tst     a", "beq     pbj0", "sub     #>$000001,a", f"move    a1,{X(0x3c)}")
    s += "; the trig's rising edge: the bit now or in a light call since ($64), where the last full call ($33) had it clear;\n"
    s += "; taken when the count is 0 (else dropped); logical ops on a1 only (their Z is a1's), so a2 never matters\n"
    s += "pbj0:\n" + L(f"move    {X(0x33)},x0", f"move    {X(0x64)},y0", "clr     b", f"move    b1,{X(0x64)}", "move    x:(r6+$12),a",
                      f"and     #>{h(R.TRIG)},a", f"move    a1,{X(0x33)}", "or      y0,a", "or      x0,a", "eor     x0,a", "beq     pbj8",
                      f"move    {X(0x3c)},a", "tst     a", "bne     pbj8", f"move    #>{R.MINI},x0", f"move    x0,{X(0x3c)}",
                      f"move    {X(0x22)},a", "tst     a", "beq     pbj2", "move    #>$2,x0", f"move    x0,{X(0x22)}")
    s += "pbj2:\n"
    s += "; the LFSR (Galois, shifting right)\n"
    s += L(f"move    {X(0x25)},a", f"move    #>{h(R.TAPS)},x0", f"do      #{R.LFSR_STEPS},>pbjl", "clr     b", "lsr     a", "tcs     x0,b",
           "move    b1,y0", "eor     y0,a")
    s += "pbjl:\n" + L(f"move    a1,{X(0x25)}")
    s += "; the zone's chance, 1/8 + (v - lo) x 4 K4; jump when the LFSR's low 23 bits are under it\n"
    s += L("move    x1,b", f"move    #>{h(lo[0])},x0", f"move    #>{h(R.K4[0])},y1", f"cmp     #>{h(lo[1])},b", "blt     pbj1",
           f"move    #>{h(lo[1])},x0", f"move    #>{h(R.K4[1])},y1", f"cmp     #>{h(lo[2])},b", "blt     pbj1",
           f"move    #>{h(lo[2])},x0", f"move    #>{h(R.K4[2])},y1")
    s += "pbj1:\n" + L("sub     x0,b", "move    b,x0", "mpy     x0,y1,b", "asl     #2,b,b", f"add     #>{h(R.C0)},b",
                      f"move    {X(0x25)},a", "and     #>$7fffff,a", "move    a1,y0", "move    y0,a", "cmp     b,a",
                      f"move    #>{h(R.QUARTER)},b", "bge     pbj7")
    s += "; the interval: the zone's set by the LFSR's low 3 bits, as q/4 (the index re-extended from a1: and keeps a2)\n"
    s += L(f"move    {X(0x25)},a", "and     #>$000007,a", "move    a1,y0", "move    y0,a", "bsr     pbch")
    s += "; past +-25 semitones from voice 1's pitch now (1/4 + q (s' - 1/4) beyond W_UP or W_DN): the mirror, index xor 4\n"
    s += L(f"move    {X(0x61)},a", f"sub     #>{h(R.QUARTER)},a", "move    a,x0", "move    b1,y1", "mpy     x0,y1,a", "asl     #2,a,a",
           f"add     #>{h(R.QUARTER)},a", f"cmp     #>{h(R.W_UP)},a", "blt     pbjm", f"cmp     #>{h(R.W_DN)},a", "ble     pbj7")
    s += "pbjm:\n" + L("move    y0,a", "eor     #>$000004,a", "bsr     pbch")
    s += "pbj7:\n" + L(f"move    b1,{X(0x08)}")
    s += "; JUMP 0 is PTCH\n"
    s += "pbj8:\n" + L("move    x1,a", "tst     a", "bne     pbj9", f"move    #>{h(R.QUARTER)},x0", f"move    x0,{X(0x08)}")
    s += "; the steps' targets: voice 2's as it is; voice 1's s' = 1/4 + q (s' - 1/4), folded an octave back past +-25\n"
    s += "pbj9:\n" + L(f"move    {X(0x71)},x0", f"move    x0,{X(0x5b)}", f"move    {X(0x08)},a", f"cmp     #>{h(R.QUARTER)},a",
                      "bne     pbk0", f"move    {X(0x61)},x0", f"move    x0,{X(0x4b)}", "bra     pbk9")
    s += "pbk0:\n" + L(f"move    {X(0x61)},a", f"sub     #>{h(R.QUARTER)},a", "move    a,x0", f"move    {X(0x08)},y1", "mpy     x0,y1,a",
                      "asl     #2,a,a", f"add     #>{h(R.QUARTER)},a", f"cmp     #>{h(R.W_UP)},a", "bge     pbk1",
                      f"add     #>{h(R.QUARTER)},a", "asr     a", "bra     pbk2")
    s += "pbk1:\n" + L(f"cmp     #>{h(R.W_DN)},a", "ble     pbk2", "asl     a", f"sub     #>{h(R.QUARTER)},a")
    s += "pbk2:\n" + L(f"move    a,{X(0x4b)}")
    s += "pbk9:\n"
    return s


def intervals():
    """pbch: the q/4 of entry a (0-7, a clean accumulator) of the zone JUMP's word in x1 picks, into b; x0 scratch."""
    lo = [v << 16 for v in R.JUMP_LO]

    def chain(z):
        t = R.JQ[z]
        c = L(f"move    #>{h(t[0])},b")
        for k in range(1, 8):
            c += L(f"move    #>{h(t[k])},x0", f"cmp     #>{h(k)},a", "teq     x0,b")
        return c + L("rts")
    s = "; JUMP's sets as q/4: entry a of the zone x1 picks, into b\n"
    s += "pbch:\n" + L("move    x1,b", f"cmp     #>{h(lo[1])},b", "blt     pbh0", f"cmp     #>{h(lo[2])},b", "blt     pbh1") + chain(2)
    s += "pbh1:\n" + chain(1)
    s += "pbh0:\n" + chain(0)
    return s


def quiet_and_targets():
    s = "; quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared\n"
    s += L("clr     b", f"move    {X(0x18)},a", "tst     a", "bne     pbq1", f"move    {X(0x19)},a", f"cmp     #>{h(R.QUIET)},a", "bge     pbq1", "move    #>$1,b")
    s += "pbq1:\n" + L(f"move    b1,{X(0x26)}", "clr     a", f"move    a,{X(0x18)}", f"move    a,{X(0x19)}", "tst     b",
                      "beq     pbq2", f"move    a,{X(0x0d)}", f"move    a,{X(0x0e)}")
    s += "pbq2:\n"
    s += "; the freeze F: up 1/256 a call while FDBK is 127 and no MODE change is pending, else down; the input's gain 1/2 - F\n"
    s += L(f"move    {X(0x12)},b", f"move    #>{h(R.FSTEP)},x0", "move    x:(r6+$4),a", "and     #>$7fffff,a",
           "cmp     #>$7f0000,a", "blt     pbz1", f"move    {X(0x21)},a", "tst     a", "bne     pbz1", "add     x0,b",
           "move    #>$400000,x0", "cmp     x0,b", "tgt     x0,b", "bra     pbz2")
    s += "pbz1:\n" + L("sub     x0,b", "clr     a", "tst     b", "tlt     a,b")
    s += "pbz2:\n" + L(f"move    b1,{X(0x12)}", "move    #>$400000,a", "sub     b,a", f"move    a1,{X(0x24)}")
    s += "; FDBK x 0.75 x (1 - VOC2 / 2), blended by 2F to the freeze's FZ (1 - v + v^2 / 2); none when quiet or a MODE\n"
    s += "; change is pending; TONE's k = k0 + kd t^2; WIDE's gains\n"
    s += knob(0x3, 0x7fffff, "x1") + L("move    #>$7fffff,a", "move    x1,b", "asr     b", "sub     b,a", f"move    a,{X(0x1c)}")
    s += knob(0x4, 0x7fffff, "x0") + L(f"move    #>{h(R.FB_MAX)},y1", "mpy     x0,y1,a", "move    a,x0", f"move    {X(0x1c)},y1",
                                         "mpy     x0,y1,a", f"move    a,{X(0x1b)}", f"move    {X(0x12)},b", "tst     b", "beq     pbz3", "move    x1,x0", "move    x1,y1", "mpy     x0,y1,a",
                                         "asr     a", "add     #>$7fffff,a", "sub     x1,a", "move    a,x0", f"move    #>{h(R.FZ)},y1",
                                         "mpy     x0,y1,a", "move    a,x0", f"move    {X(0x1b)},b", "move    x0,a", "sub     b,a",
                                         "move    a,x0", f"move    {X(0x12)},y1", "mpy     x0,y1,a", "asl     a", "add     b,a")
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
    s += "; the first call starts the steps, the wet's level and voice 2's delay on their targets; later the steps move a\n"
    s += "; quarter of the way a call (about 4 ms) and the level a 16th\n"
    s += L(f"move    {X(0x22)},a", "tst     a", "bne     pbs1")
    for src, dst in ((0x4b, 0x42), (0x5b, 0x52), (0x1f, 0x11), (0x3e, 0x5c)):
        s += L(f"move    {X(src)},x0", f"move    x0,{X(dst)}")
    s += L("bra     pbs2")
    s += "pbs1:\n"
    for run, tgt in ((0x42, 0x4b), (0x52, 0x5b)):
        s += L(f"move    {X(run)},a", f"move    {X(tgt)},b", "sub     a,b", "move    b,x0", f"move    #>{h(R.SLEW)},y1",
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
    s += "; the splice: each voice's silent head tries one more offset (or the window changes); not on the first call,\n"
    s += "; nor on one that took a trig ($22 2: it did the draw instead)\n"
    s += L(f"move    {X(0x22)},a", "cmp     #>$000001,a", "bne     pbsy", "move    r7,r1", "move    #>$40,n1", "move    #>$10,n3",
           "move    (r1)+n1", "move    #>$10,n1", "move    #>$10,n5", "bsr     pbss", "move    (r1)+n1", "bsr     pbss",
           "move    (r1)-n1")
    s += "pbsy:\n" + L("move    #>$1,x0", f"move    x0,{X(0x22)}", "bsr     pbpp")
    return s


def sample_loop():
    s = "; The sample loop\n" + "pblp:\n" + L("move    #>$1,n0", "move    #>$2,n5", "do      n7,>pbsl")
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
    s += "; the ring: the input x its gain (1/2, less as it freezes) + the wet x the feedback at the write frame; frames\n"
    s += "; 0-31 also into the guard\n"
    s += L(f"move    {X(0x02)},a", "asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5", f"add     #>{R.GUARD},a",
           f"move    {X(0x37)},b", "cmp     a,b", "tgt     a,b", "move    b1,r4",
           f"move    {X(0x28)},x0", f"move    {X(0x24)},y1", "mpy     x0,y1,a", f"move    {X(0x0d)},x0", f"move    {X(0x15)},y1",
           "mac     x0,y1,a", "move    a,y:(r5)+", "move    a,y:(r4)+", f"move    {X(0x0e)},x0", "mpy     x0,y1,a",
           f"move    {X(0x29)},x0", f"move    {X(0x24)},y1", "mac     x0,y1,a",
           "move    a,y:(r5)", "move    a,y:(r4)", f"move    {X(0x02)},a", "sub     #>$000001,a", f"move    #>{R.N - 1},x0", "tlt     x0,a",
           f"move    a1,{X(0x02)}")
    s += "; MIX: the wet (x2, two macs) x D x the wet's level ($0f) + the dry + the dry x (K - 1) ($06)\n"
    s += L(f"move    {X(0x0f)},y1", f"move    {X(0x0f)},x1", f"move    {X(0x06)},y0")
    s += L(f"move    {X(0x0d)},x0", "mpy     x0,y1,a", "mac     x0,y1,a", f"move    {X(0x28)},x0", "add     x0,a", "move    y0,y1",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += L(f"move    {X(0x29)},x0", "mpy     x0,y1,a", "add     x0,a", f"move    {X(0x0e)},x0", "move    x1,y1", "mac     x0,y1,a",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += "pbsl:\n" + L("nop", "rts")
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
    s += L("move    a,x0", "move    y1,b", f"move    {X(0x2e)},y1", "mpy     x0,y1,a", f"move    a,{X(0x31)}", "move    y0,x0",
           "mpy     x0,y1,a", f"move    a,{X(0x30)}")
    s += "; head B\n"
    s += L("move    b,y1", f"move    {X(v + 14)},a", "eor     x1,a", f"move    {head_b[0]},x0", "add     x0,a",
           f"move    {head_b[1]},x0", "add     x0,a")
    s += wrap("a", "b")
    s += L("asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5")
    s += interp()
    s += L("move    #>$7fffff,b", f"move    {X(0x2e)},x0", "sub     x0,b", "move    b,y1", "move    a,x0", f"move    {X(0x31)},a",
           "mac     x0,y1,a", "move    y0,x0", f"move    {X(0x30)},b", "mac     x0,y1,b")
    return s


def rewindow():
    """Inline in pbss (r1 = the voice): while one head plays alone (with a margin) and the other is silent, the window
    halves or doubles toward the one the pitch asks for ($v+f). The phase keeps its high bits and its low bits are
    doubled (half the window) or halved (double), so the playing head's fraction stays exact; its whole frames change by
    whole - whole', which its offset takes; the silent head's offset is 0 and its search starts again. A voice doubles
    only while its playing head is under 2C, whichever way it moves (a jump or the step's slew can turn it upward later). $2a the playing head (1 A, 2 B), $2b its phase, $2c its offset, $2d
    the new phase, $2e the new window, $31 1 when doubling."""
    s = "; the window: toward the one the pitch asks for, while one head plays alone\n"
    s += L("move    x:(r1+15),a", "move    x:(r1+1),x0", "cmp     x0,a", "beq     pbwz", f"move    {X(0x28)},a",
           "sub     #>$400000,a", "abs     a", f"move    {X(0x3a)},x0", "move    #>$1,b", f"move    {X(0x28)},y0", "cmp     x0,a",
           "ble     pbw1", "add     x0,a", "sub     #>$400000,a", "tst     a", "blt     pbwz", "move    #>$2,b", f"move    {X(0x29)},y0")
    s += "pbw1:\n" + L(f"move    b1,{X(0x2a)}", f"move    y0,{X(0x2b)}", "cmp     #>$000001,b", "move    x:(r1+3),a",
                      "move    x:(r1+4),x0", "tne     x0,a", f"move    a1,{X(0x2c)}", "abs     a", f"move    {X(0x38)},x0", "cmp     x0,a",
                      "bgt     pbwz", "move    x:(r1+15),a", "move    x:(r1+1),x0", "cmp     x0,a", "ble     pbw2",
                      f"move    {X(0x2b)},a", f"move    {X(0x3b)},x0", "cmp     x0,a",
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
    for _ in range(4):
        s += L("move    y:(r5)+n5,a", "move    y:(r3)+n3,x0", "sub     x0,a", "abs     a", "add     a,b")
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
    s += "pbmd:\n" + L(f"move    {X(0x27)},a", f"move    a1,{X(0x20)}", "clr     b", f"move    b,{X(0x43)}", f"move    b,{X(0x44)}",
                      f"move    b,{X(0x46)}", f"move    b,{X(0x53)}", f"move    b,{X(0x54)}", f"move    b,{X(0x56)}", "move    #>$010000,x0",
                      "cmp     x0,a", "beq     pbd1", "move    #>$020000,x0", "cmp     x0,a", "beq     pbd2")

    def table(m):
        mm, k, st, c, hwm, twoc, ls, lm, lu = R.MODES[m]
        for w in (ls, lm, lu):
            assert w & (w - 1) == 0      # L a power of two: whole(p + 1/2) = whole(p) xor L/2
        vals = ((mm, 0x0b), (k, 0x38), (st, 0x39), (R.HALF - c, 0x3f), (hwm, 0x3a), (twoc, 0x3b), (ls, 0x09), (lm, 0x0a),
                (lu, 0x23), (lm, 0x41), (lm, 0x51), (lm >> 1, 0x4e), (lm >> 1, 0x5e), ((1 << 25) // lm, 0x60),
                ((1 << 25) // lm, 0x70), (R.P0, 0x40), (R.P0, 0x45), (R.P0, 0x50), (R.P0, 0x55), (lm, 0x4f), (lm, 0x5f))
        return "".join(L(f"move    #>{h(v)},x0", f"move    x0,{X(off)}") for v, off in vals)
    s += table(0) + L("bra     pbd9")
    s += "pbd1:\n" + table(1) + L("bra     pbd9")
    s += "pbd2:\n" + table(2)
    s += "pbd9:\n"
    s += phase_steps()
    return s


def phase_steps():
    """Each voice's step x Lr a sample, rounded to 24 bits at $v+d, and voice 1's heads' delay bases + offsets ($4a A, $62 B):
    at the end of a full call (the steps, the base, the windows and the splice's offsets set) and when MODE sets them."""
    s = "; each voice's phase step x Lr and voice 1's heads' bases, for the loop (falls through from pbmd)\n"
    s += "pbpp:\n"
    for v in (0x40, 0x50):
        s += L(f"move    {X(v + 0x20)},y1", "clr     a", "move    #>$800000,a0", f"move    {X(v + 2)},x0", "mac     x0,y1,a",
               f"move    a1,{X(v + 13)}")
    s += L(f"move    {X(0x4c)},a", f"move    {X(0x4c)},b", f"move    {X(0x43)},x0", "add     x0,a", f"move    {X(0x44)},x0",
           "add     x0,b", f"move    a1,{X(0x4a)}", f"move    b1,{X(0x62)}")
    return s + L("rts")


def proc():
    s = "proc:\n" + L(f"move    {X(0x01)},a", "tst     a", "beq     pbzz")
    s += clear_chunk()
    s += L("move    #>$ffffff,m4", "move    #>$ffffff,m5")
    s += full_call() + pitch() + quiet_and_targets() + sample_loop()
    return s


def main():
    src = (HEADER + init() + proc() + search() + pitch_sub() + intervals() + modes() + "pbzz:\n" + L("rts"))
    (HERE / "engine.asm").write_text(src)
    print("wrote engine.asm,", src.count("\n"), "lines")


if __name__ == "__main__":
    main()
