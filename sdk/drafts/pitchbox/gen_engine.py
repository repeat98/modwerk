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
; The track goes, at half scale, into a stereo ring in the FX2 slot's buffer:
; {R.N} frames of L and R, the write frame counting down, then frames 0-31
; again (a guard) and a dummy frame. On an FX1-sized slot (base under $4000)
; the frames pass dry. Each of two voices reads the ring with two heads half a
; window apart: the voice's phase p moves (1 - ratio) / L a sample, a head
; reads at DMIN + K + p L + its offset samples back (interpolated), and the
; heads crossfade by S (triangle - 1/2) + 1/2, limited to 0..1, so one plays
; alone except near the other's wrap. While a head is silent after its wrap,
; each call tries one more offset in -K..K, by four words 8 frames apart,
; against the playing head and keeps the best match: a waveform-matched splice.
; MODE: SMTH 2048/8 (K 256), TIGHT 1024/8 (K 128), GRIT 512/64 (K 128), ARP
; (SMTH's window, voice 1 stepping 0, PTCH, INTV, +12 a sixteenth at the
; tempo, a trig restarting it). The ratio is 2^x from a 4th-order polynomial a
; call; the phase step glides to it at GLID's rate. DTUN detunes the voices
; apart, its depth drifting (voice 1 on a sine, voice 2 a cosine, 0.15 Hz).
; DLY2 delays voice 2 up to 100 ms (sliding a sample a sample). Voice 2 is scaled by VOC2; WIDE
; turns voice 1 left and voice 2 right. The wet passes TONE's one-pole low-
; pass, is fed back into the ring at FDBK (at most 0.85) and blended by MIX.
; A MODE change fades the wet out and swaps once nearly silent. A call after
; a silent one whose wet stayed faint clears the feedback and TONE's states.
;
; Knobs (value<<16): PTCH r6+0 (0-24), FINE r6+1, INTV r6+2 (0-24), VOC2 r6+3,
; FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; WIDE slot 8 (r6+$d bits 16-23), GLID slot 9, DTUN slot 10 (r6+$e bits
; 16-23), DLY2 slot 11 (bits 8-15); the tempo word r6+$13, the trig word r6+$12.
;
; State (X, offsets from r7; init clears $00..$5f): see reference.py, except
; what the engine keeps in its own form: $0a L (not L/4096: mpy by it leaves the
; whole frames in a1), $3f 1/2 - C, $23 L/2, $14 VOC2 x WIDE's gain (a call),
; $v+d/$v+e each voice's step x Lr (48 bits), $4a/$4f voice 1's base + head A's
; and B's offsets, $5a voice 2's base + the write frame. Every product is the
; signed mpy/mac x0,y1 form; labels are pb and two characters.
; CYCLES_FORWARD_BRANCHES
"""


def init():
    s = "init:\n" + L("clr     a", "move    r7,r5", "move    #>$ffffff,m5", "do      #$60,>pbi0", "move    a,x:(r5)+")
    s += "pbi0:\n" + L("nop", "move    x:>$213,r4", "move    #>$ffffff,m4", "nop", "move    x:(r4),x0",
                      f"move    x0,{X(0x00)}", "move    x0,a", "move    #>$4000,x0", "sub     x0,a", "clr     b",
                      "move    #>$1,x0", "tst     a", "tpl     x0,b", f"move    b,{X(0x01)}", f"move    {X(0x00)},a",
                      f"move    #>{R.GUARD},x0", "add     x0,a", f"move    a1,{X(0x36)}", f"move    #>{R.DUMMY - R.GUARD},x0",
                      "add     x0,a", f"move    a1,{X(0x37)}", "tst     b", "beq     pbi2",
                      f"move    {X(0x00)},r4", "clr     a", f"move    #>{R.R},x0", "do      x0,>pbi1", "move    a,y:(r4)+")
    s += "pbi1:\n" + L("nop")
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


def arp():
    s = "; ARP: a sixteenth's samples at the tempo (none or under 30 BPM is 120, over 300 is 300); a trig restarts\n"
    s += L("move    x:(r6+$13),b", "asr     #8,b,b", "move    b1,x0", "move    x0,b", "cmp     #>$2d0,b",
           "move    #>$b40,x0", "tlt     x0,b", "move    #>$1c20,x0", "cmp     x0,b", "tgt     x0,b", "move    b1,x0",
           f"move    {X(0x33)},a", "cmp     x0,a", "beq     pbt9", f"move    x0,{X(0x33)}",
           f"move    #>{h(R.SIXTEENTH >> 24)},a", f"move    #>{h(R.SIXTEENTH)},a0", "bsr     pbdi", f"move    x0,{X(0x3c)}",
           "clr     a", f"move    a,{X(0x3b)}")
    s += "pbt9:\n" + L("move    x:(r6+$12),a", f"and     #>{h(R.TRIG)},a", "beq     pba1", "move    x:(r6+$12),a", "and     #>$f,a",
           "move    a1,x0", "move    n7,b", "cmp     x0,b", "ble     pba1", "sub     x0,b", f"move    b1,{X(0x3b)}", "clr     a",
           f"move    a,{X(0x3a)}", "bra     pba2")
    s += "pba1:\n" + L(f"move    {X(0x3b)},a", "move    n7,x0", "add     x0,a", f"move    {X(0x3c)},x0", "cmp     x0,a",
                      "blt     pba3", "sub     x0,a", f"move    a1,{X(0x3b)}", f"move    {X(0x3a)},a", "add     #1,a", "and     #>$3,a", f"move    a1,{X(0x3a)}", "bra     pba2")
    s += "pba3:\n" + L(f"move    a1,{X(0x3b)}")
    s += "pba2:\n"
    s += "; a full call (16 frames since the last, or the first) does the rest; a light one only holds the runs and plays\n"
    s += L("clr     b", "move    #>$1,y0", f"move    {X(0x35)},a", "move    n7,x0", "add     x0,a", "cmp     #16,a",
           "tge     y0,b", f"move    a1,{X(0x35)}", f"move    {X(0x22)},a", "tst     a", "teq     y0,b", f"move    b1,{X(0x34)}",
           "tst     b", "beq     pbfl", "clr     a", f"move    a,{X(0x35)}")
    s += "pbfl:\n" + L("move    n7,x0", f"move    #>{h(R.THETA)},y1", "mpy     x0,y1,a",
           "move    a0,a", "asr     a", f"move    {X(0x3d)},x0", "add     x0,a", f"move    a1,{X(0x3d)}", f"move    {X(0x34)},b", "tst     b", "bne     pbfu",
           "clr     a", f"move    a,{X(0x10)}", f"move    a,{X(0x12)}", "bra     pblp")
    s += "pbfu:\n"
    s += "; voice 1's semitone word: PTCH, or in ARP the figure 0, PTCH, INTV, +12\n"
    s += knob(0x0, 0x7fffff, "x0") + L(f"move    x0,{X(0x1d)}", f"move    {X(0x20)},a", "cmp     #>$030000,a",
                                         "bne     pbp9", f"move    {X(0x3a)},a", "tst     a", "bne     pbp1", "move    #>$0c0000,x0",
                                         f"move    x0,{X(0x1d)}", "bra     pbp9")
    s += "pbp1:\n" + L("cmp     #1,a", "beq     pbp9", "cmp     #2,a", "bne     pbp3")
    s += knob(0x2, 0x7fffff, "x0") + L(f"move    x0,{X(0x1d)}", "bra     pbp9")
    s += "pbp3:\n" + L("move    #>$180000,x0", f"move    x0,{X(0x1d)}")
    s += "pbp9:\n"
    return s


def drift():
    s = "; the drift: DTUN's depth swings 0.2-1.0, voice 1 on a sine, voice 2 a cosine\n"
    s += knob(0xe, 0x7f0000, "x0") + L(f"move    #>{h(R.K_DTUN)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1b)}")
    for theta_shift, dst in ((False, 0x2c), (True, 0x2d)):
        s += L(f"move    {X(0x3d)},a")
        if theta_shift:
            s += L("add     #>$400000,a", "move    a1,x0", "move    x0,a")
        s += L("move    a1,x1", "abs     a", "move    #>$7fffff,b", "sub     a,b", "move    b,y1", "move    x1,x0", "mpy     x0,y1,a",
               "asl     #2,a,a", "move    a,x0", f"move    #>{h(R.DRIFTA)},y1", "mpy     x0,y1,a", f"add     #>{h(R.DRIFT0)},a", "move    a,y1", f"move    {X(0x1b)},x0", "mpy     x0,y1,a", f"move    a,{X(dst)}")
    return s


def pitch():
    s = "; Each voice's pitch in units of 2400 cents (x / 2) and its phase step's target\n"
    s += knob(0x1, 0x7fffff, "x0") + L("move    x0,b", "sub     #>$400000,b", "move    b,x0",
                                         f"move    #>{h(R.K_FINE)},y1", "mpy     x0,y1,a", f"move    a,{X(0x1a)}")
    for src, sign, dt, dst in ((X(0x1d), "add", 0x2c, 0x4b), (None, "sub", 0x2d, 0x5b)):
        if src:
            s += L(f"move    {src},x0")
        else:
            s += knob(0x2, 0x7fffff, "x0")
        s += L(f"move    #>{h(R.K_SEMI)},y1", "mpy     x0,y1,a", "asl     #3,a,a", "sub     #>$400000,a",
               f"move    {X(0x1a)},x0", "add     x0,a", f"move    {X(dt)},x0", f"{sign}     x0,a", "move    a,x1", "bsr     pbsw",
               f"move    a,{X(dst)}")
    s += "; GLID: (1 - t)^3 a call, at least 1/4096\n"
    s += knob_low(0xd, "x0") + L("move    #>$7fffff,a", "sub     x0,a", "move    a,x0", "move    x0,y1", "mpy     x0,y1,a",
                                 "move    a,y1", "mpy     x0,y1,a", f"move    #>{h(R.GMIN)},x0", "cmp     x0,a", "tlt     x0,a",
                                 f"move    a,{X(0x25)}")
    return s


def quiet_and_targets():
    s = "; quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared\n"
    s += L("clr     b", f"move    {X(0x18)},a", "tst     a", "bne     pbq1", f"move    {X(0x19)},a", f"cmp     #>{h(R.QUIET)},a", "bge     pbq1", "move    #>$1,b")
    s += "pbq1:\n" + L(f"move    b1,{X(0x26)}", "clr     a", f"move    a,{X(0x18)}", f"move    a,{X(0x19)}", "tst     b",
                      "beq     pbq2", f"move    a,{X(0x0d)}", f"move    a,{X(0x0e)}")
    s += "pbq2:\n"
    s += "; FDBK x 0.75 x (1 - VOC2 / 2), none when quiet or a MODE change is pending; TONE's k = k0 + kd t^2; WIDE's gains\n"
    s += knob(0x3, 0x7fffff, "x1") + L("move    #>$7fffff,a", "move    x1,b", "asr     b", "sub     b,a", f"move    a,{X(0x1c)}")
    s += knob(0x4, 0x7fffff, "x0") + L(f"move    #>{h(R.FB_MAX)},y1", "mpy     x0,y1,a", "move    a,x0", f"move    {X(0x1c)},y1",
                                         "mpy     x0,y1,a", f"move    {X(0x26)},b", f"move    {X(0x21)},x0", "or      x0,b",
                                         "move    #>0,y0", "tne     y0,a", f"move    a,{X(0x15)}")
    s += knob_low(0xc, "x0") + L("move    x0,y1", "mpy     x0,y1,a", "move    a,x0", f"move    #>{h(R.TONE_KD)},y1",
                                 "mpy     x0,y1,a", f"add     #>{h(R.TONE_K0)},a", f"move    a,{X(0x0c)}")
    s += knob(0xd, 0x7f0000, "x0") + L("move    #>$7fffff,a", "sub     x0,a", f"move    a,{X(0x16)}", f"move    a,{X(0x17)}")
    s += "; targets: MIX (127 and above whole), the wet's level (none while a change is pending); VOC2; DLY2 (x 256)\n"
    s += knob(0x5, 0x7fffff, "x0") + L("move    x0,a", "cmp     #>$7f0000,a", "move    #>$7fffff,y1",
                                         "tge     y1,a", f"move    a1,{X(0x1d)}", "move    #>$7fffff,a", f"move    {X(0x21)},b",
                                         "tst     b", "move    #>0,y0", "tne     y0,a", f"move    a1,{X(0x1e)}")
    s += L("move    x1,x0", f"move    x0,{X(0x13)}", f"move    {X(0x17)},y1", "mpy     x0,y1,a", f"move    a,{X(0x14)}")  # VOC2, still in x1
    s += knob_low(0xe, "x0") + L(f"move    #>{h(R.DLY_K)},y1", "mpy     x0,y1,a", "asr     #2,a,a", "move    a1,b", "asr     #8,b,b",
                                 f"move    {X(0x38)},a", f"add     #{R.DMIN},a", "move    b1,x0", "add     x0,a",
                                 f"move    a1,{X(0x3e)}")
    s += "; the first call starts every run on its target; later the steps glide at GLID's rate, DLY2 a 16th a call\n"
    s += L(f"move    {X(0x22)},a", "tst     a", "bne     pbs1")
    for src, dst in ((0x4b, 0x42), (0x5b, 0x52), (0x1d, 0x0f), (0x1e, 0x11), (0x3e, 0x5c)):
        s += L(f"move    {X(src)},x0", f"move    x0,{X(dst)}")
    s += L("move    #>$1,x0", f"move    x0,{X(0x22)}", "bra     pbs2")
    s += "pbs1:\n"
    for run, tgt in ((0x42, 0x4b), (0x52, 0x5b)):
        s += L(f"move    {X(run)},a", f"move    {X(tgt)},b", "sub     a,b", "move    b,x0", f"move    {X(0x25)},y1",
               "mac     x0,y1,a", f"move    a,{X(run)}")
    s += "pbs2:\n"
    for tgt, run, sh in ((0x1d, 0x0f, 4), (0x1e, 0x11, 8)):
        s += L(f"move    {X(tgt)},a", f"move    {X(run)},x0", "sub     x0,a", f"asr     #{sh},a,a", f"move    a,{X(run + 1)}")
    s += "; voice 1's delay base: DMIN + K (voice 2's slides to its target a sample a sample in the loop)\n"
    s += L(f"move    {X(0x38)},a", f"add     #{R.DMIN},a", f"move    a1,{X(0x4c)}")
    s += "; the splice: each voice's silent head tries one more offset\n"
    s += L("move    r7,r1", "move    #>$40,n1", "move    #>$10,n3",
           "move    (r1)+n1", "move    #>$10,n1", "move    #>$10,n5", "bsr     pbss", "move    (r1)+n1", "bsr     pbss",
           "move    (r1)-n1", "bsr     pbpp")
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
    s += "; the ring: half the input + the wet x the feedback at the write frame; frames 0-31 also into the guard\n"
    s += L(f"move    {X(0x02)},a", "asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5", f"add     #>{R.GUARD},a",
           f"move    {X(0x37)},b", "cmp     a,b", "tgt     a,b", "move    b1,r4",
           f"move    {X(0x28)},a", "asr     a", f"move    {X(0x0d)},x0", f"move    {X(0x15)},y1", "mac     x0,y1,a",
           "move    a,y:(r5)+", "move    a,y:(r4)+", f"move    {X(0x29)},a", "asr     a", f"move    {X(0x0e)},x0", "mac     x0,y1,a",
           "move    a,y:(r5)", "move    a,y:(r4)", f"move    {X(0x02)},a", "sub     #1,a", f"move    #>{R.N - 1},x0", "tlt     x0,a",
           f"move    a1,{X(0x02)}")
    s += "; MIX: the wet (x2) x MIX x the wet's level + the dry x (1 - MIX); the right sums its products the other way round\n"
    s += L(f"move    {X(0x0f)},x0", f"move    {X(0x11)},y1", "mpy     x0,y1,a", "move    a,y1", "move    a,x1", "move    #>$7fffff,a",
           "sub     x0,a", "move    a,y0")
    s += L(f"move    {X(0x0d)},b", "asl     b", "move    b,x0", "mpy     x0,y1,a", f"move    {X(0x28)},x0", "move    y0,y1",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += L(f"move    {X(0x29)},x0", "mpy     x0,y1,a", f"move    {X(0x0e)},b", "asl     b", "move    b,x0", "move    x1,y1",
           "mac     x0,y1,a", "move    a,x:(r0)+")
    s += "pbsl:\n" + L("nop", "rts")
    return s


def interp():
    """The frame at r5 and the one older, interpolated by y1 (n5 = 2): l0, l1, then r0, r1; out y0 = L, a = R."""
    return L("move    y:(r5)+n5,a", "move    y:(r5)-,b", "sub     a,b", "move    b,x0", "mac     x0,y1,a", "move    a,y0",
             "move    y:(r5)+n5,a", "move    y:(r5),b", "sub     a,b", "move    b,x0", "mac     x0,y1,a")


def voice(v):
    """One voice, inline, at block v: the phase (+ the call's step x Lr, $v+d/$v+e), the write frame + its base, the
    crossfade, two heads; out b = L, a = R. Head A's whole frames (x1) and fraction serve head B too: its phase is
    half a cycle on and L a power of two, so its fraction is the same and its whole is A's xor L/2 ($23)."""
    s = L(f"move    {X(v)},a", f"move    {X(v + 1)},a0", f"move    {X(v + 13)},b", f"move    {X(v + 14)},b0", "add     b,a",
          "and     #>$7fffff,a", f"move    a1,{X(v)}", f"move    a0,{X(v + 1)}")
    # voice 1's delay base is a call's constant, so its heads add the write frame to $4a/$4f; voice 2's base + the write
    # frame ($5a) comes from its slide
    head_a = (X(0x02), X(0x4a)) if v == 0x40 else (X(v + 10), X(v + 3))
    head_b = (X(0x02), X(0x4f)) if v == 0x40 else (X(v + 10), X(v + 4))
    s += gain("a1")
    s += L(f"move    a,{X(0x2e)}", f"move    {X(v)},x0")
    s += "; head A: mpy by L puts the whole frames in a1 and twice the fraction in a0\n"
    s += L(f"move    {X(0x0a)},y1", "mpy     x0,y1,a", "move    a0,b", "lsr     b", "move    b1,y1", "move    a1,x1",
           f"move    {head_a[0]},b", "add     x1,b", f"move    {head_a[1]},x0", "add     x0,b")
    s += wrap("b", "a")
    s += L("asl     b", f"move    {X(0x00)},x0", "add     x0,b", "move    b1,r5")
    s += interp()
    s += L("move    a,x0", "move    y1,b", f"move    {X(0x2e)},y1", "mpy     x0,y1,a", f"move    a,{X(0x31)}", "move    y0,x0",
           "mpy     x0,y1,a", f"move    a,{X(0x30)}")
    s += "; head B\n"
    s += L("move    b,y1", f"move    {X(0x23)},a", "eor     x1,a", f"move    {head_b[0]},x0", "add     x0,a",
           f"move    {head_b[1]},x0", "add     x0,a")
    s += wrap("a", "b")
    s += L("asl     a", f"move    {X(0x00)},x0", "add     x0,a", "move    a1,r5")
    s += interp()
    s += L("move    #>$7fffff,b", f"move    {X(0x2e)},x0", "sub     x0,b", "move    b,y1", "move    a,x0", f"move    {X(0x31)},a",
           "mac     x0,y1,a", "move    y0,x0", f"move    {X(0x30)},b", "mac     x0,y1,b")
    return s


def search():
    s = "; The splice for the voice at r1: a head wrapping starts its search; while it stays silent each call tries\n"
    s += "; more offsets, each scored by four words 8 frames apart against the playing head, and keeps the best\n"
    s += "pbss:\n" + L("move    x:(r1),a", f"move    a1,{X(0x28)}", "add     #>$400000,a", "and     #>$7fffff,a",
                      f"move    a1,{X(0x29)}", "move    x:(r1+5),x0", f"move    {X(0x28)},a", "sub     x0,a", "abs     a",
                      "cmp     #>$400000,a", "ble     pbsa", "move    #>$1,b", "bra     pbsb")
    s += "pbsa:\n" + L("move    x:(r1+5),a", "add     #>$400000,a", "and     #>$7fffff,a", "move    a1,x0",
                      f"move    {X(0x29)},a", "sub     x0,a", "abs     a", "cmp     #>$400000,a", "ble     pbsc",
                      "move    #>$2,b")
    s += "pbsb:\n" + L("move    b1,x:(r1+6)", "clr     a", "move    a1,x:(r1+7)", "move    #>$7fffff,x0", "move    x0,x:(r1+9)")
    s += "pbsc:\n" + L(f"move    {X(0x28)},x0", "move    x0,x:(r1+5)", "move    x:(r1+6),a", "tst     a", "beq     pbsz",
                      f"move    {X(0x28)},x1")
    s += gain("x1")
    s += L("move    a,x0", "move    #>$7fffff,a", "sub     x0,a", "move    x:(r1+6),b", "cmp     #1,b", "teq     x0,a",
           "tst     a", "beq     pbsd", "clr     a", "move    a,x:(r1+6)", "bra     pbsz")
    s += "pbsd:\n"
    s += "; me and the other head's phases, the other's offset; the playing head's word and the base of the candidates\n"
    s += L(f"move    {X(0x28)},x0", f"move    {X(0x29)},x1", "move    x:(r1+3),y0", "move    x:(r1+4),y1", "move    x:(r1+6),b",
           "cmp     #1,b", "move    x1,a", "teq     x0,a", f"move    a1,{X(0x2d)}", "move    x0,b", "teq     x1,b",
           "move    y0,a", "teq     y1,a", f"move    a1,{X(0x2f)}", f"move    {X(0x02)},a",
           "move    x:(r1+12),x0", "add     x0,a", f"move    a1,{X(0x30)}", "move    b1,x0", f"move    {X(0x0a)},y1",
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
           "move    x0,x:(r1+8)", "move    x:(r1+6),a", "cmp     #1,a", "bne     pbsi", "move    x0,x:(r1+3)",
           "bra     pbsh")
    s += "pbsi:\n" + L("move    x0,x:(r1+4)")
    s += "pbsh:\n" + L(f"move    {X(0x39)},x0", "move    x:(r1+7),a", "neg     a", "tfr     a,b", "add     x0,b", "tst     a", "tge     b,a",
                      "move    a1,x:(r1+7)")
    s += "pbsn:\n"
    s += "pbsz:\n" + L("rts")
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


def divide():
    s = "; x0 = floor(a / (2 x0)): a the 48-bit dividend\n"
    s += "pbdi:\n" + L("andi    #$fe,ccr", "do      #24,>pbdl", "div     x0,a")
    s += "pbdl:\n" + L("move    a0,x0", "rts")
    return s


def modes():
    s = "; The window's constants for the mode asked for ($27): Lr, LQ, SQ, K, the search's step; offsets and searches clear\n"
    s += "pbmd:\n" + L(f"move    {X(0x27)},a", f"move    a1,{X(0x20)}", "clr     b", f"move    b,{X(0x43)}", f"move    b,{X(0x44)}",
                      f"move    b,{X(0x46)}", f"move    b,{X(0x53)}", f"move    b,{X(0x54)}", f"move    b,{X(0x56)}", "move    #>$010000,x0",
                      "cmp     x0,a", "beq     pbd1", "move    #>$020000,x0", "cmp     x0,a", "beq     pbd2")

    def table(m):
        lr, lq, mm, k, st, c = R.MODES[m]
        win = lq >> 11
        assert lq == win << 11 and win & (win - 1) == 0      # L a power of two: whole(p + 1/2) = whole(p) xor L/2
        vals = (lr, win, mm, k, st, R.HALF - c, win >> 1)
        return "".join(L(f"move    #>{h(v)},x0", f"move    x0,{X(off)}") for v, off in zip(vals, (0x09, 0x0a, 0x0b, 0x38, 0x39, 0x3f, 0x23)))
    s += table(0) + L("bra     pbd9")
    s += "pbd1:\n" + table(1) + L("bra     pbd9")
    s += "pbd2:\n" + table(2)
    s += "pbd9:\n"
    s += phase_steps()
    return s


def phase_steps():
    """Each voice's step x Lr a sample, 48 bits at $v+d/$v+e, and voice 1's heads' delay bases + offsets ($4a A, $4f B):
    at the end of a full call (the steps, the base and the splice's offsets set) and when MODE sets Lr and clears offsets."""
    s = "; each voice's phase step x Lr and voice 1's heads' bases, for the loop (falls through from pbmd)\n"
    s += "pbpp:\n" + L(f"move    {X(0x09)},y1")
    for v in (0x40, 0x50):
        s += L(f"move    {X(v + 2)},x0", "mpy     x0,y1,a", f"move    a1,{X(v + 13)}", f"move    a0,{X(v + 14)}")
    s += L(f"move    {X(0x4c)},a", f"move    {X(0x4c)},b", f"move    {X(0x43)},x0", "add     x0,a", f"move    {X(0x44)},x0",
           "add     x0,b", f"move    a1,{X(0x4a)}", f"move    b1,{X(0x4f)}")
    return s + L("rts")


def proc():
    s = "proc:\n" + L(f"move    {X(0x01)},a", "tst     a", "beq     pbzz", "move    #>$ffffff,m1", "move    #>$ffffff,m3",
                      "move    #>$ffffff,m4", "move    #>$ffffff,m5")
    s += mode_logic() + arp() + drift() + pitch() + quiet_and_targets() + sample_loop()
    return s


def main():
    src = (HEADER + init() + proc() + search() + shift_word() + divide() + modes() + "pbzz:\n" + L("rts"))
    (HERE / "engine.asm").write_text(src)
    print("wrote engine.asm,", src.count("\n"), "lines")


if __name__ == "__main__":
    main()
