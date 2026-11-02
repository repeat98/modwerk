"""ECHO HALL -- a delay running into a slowly drifting figure-of-eight reverb, for FX2.

One effect: the echoes feed the hall, and BLND crossfades what is heard between the two.
Main page: TIME, FDBK, SIZE / DCY, DRFT, MIX, all lockable. SETUP: BLND, DAMP, RATE /
WIDE, LCUT. Two oscillators with a random wander move every line, the delay tap and
the damping a little, so the tail does not repeat. The tank runs at 22.05 kHz; the dry
frames pass untouched. generate.py writes echohall.asm.
"""

from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate,
                          Harness, Kind, MenuEntry, Module, Param, Proof, YBase)

# A plain 0..127 knob (both formatter words 0) whose FUNC + turn stops at 0, 64 and
# 127: stock's three-stop edit handler, written on every knob so none depends on what
# the donor's slot carries (docs/module-guides/effects.md, Traps).
K = dict(formatter_word=0, widget_word=0, word_12a=0x400328e4)

MODULE = Module(
    name="echohall",
    key="ECHOHALL",
    kind=Kind.DSP_EFFECT,
    doc="Delay into a slowly drifting figure-of-eight reverb: time, feedback, size, decay, drift, blend.",
    category=Category.TRACK, author="GnocchiBalboa", author_url="https://github.com/GnocchiBalboa",
    proof=Proof.UNTESTED, proof_note="in development; no module behaviour has been verified",
    menu=MenuEntry(fx2_id=0x07, donor_desc=0x400d58b8,   # DARK REV's descriptor, every field written
                   abbr=b"ECHL", fullname=b"Echo Hall", build_tag=False),
    params=(
        Param(b"TIME", 70, 128, True, doc="delay 7..237 ms in free time; moving it glides the pitch of the repeats", **K),
        Param(b"FDBK", 56, 128, True, doc="repeats: up to 0.92 of each repeat goes round again, so they always decay", **K),
        Param(b"SIZE", 100, 128, True, doc="space: the hall from a small box to its full length; glides as it moves", **K),
        Param(b"DCY", 96, 128, True, doc="hall decay: a short room at 0, tens of seconds at 127", **K),
        Param(b"DRFT", 32, 128, True, doc="how far the hall, the delay and the damping drift; a gentle drift at 0, extreme at 127", **K),
        Param(b"MIX", 51, 128, True, doc="equal-power dry/wet; 0 is exactly the dry signal", **K),
        Param(b"BLND", 64, 128, True, doc="0 is only the hall, 127 only the echoes, 64 both equally loud", **K),
        Param(b"DAMP", 12, 128, True, doc="how quickly the hall and the repeats lose their highs", **K),
        Param(b"RATE", 100, 128, True, doc="drift speed, 0.03 to 3 Hz", **K),
        Param(b"WIDE", 96, 128, True, doc="stereo width of the wet signal, from mono to full", **K),
        Param(b"LCUT", 24, 128, True, doc="removes lows from what enters the delay and the hall, 10 to 860 Hz", **K),
        Param(),
    ),
    dsp=DspSection(asm="modules/echohall/echohall.asm", priority=18,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER,
                   r7_latch_slot=None, gate_label=None),
    # The ring stops at +$3DFD of the 16K FX2 slot: Sidechain Compressor keeps its cross-core
    # key window in the last $202 words of the bank-track-3 slots (issue #696).
    claims=Claims(stock_instance_buffer=True, buffer_words=15870),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/echohall/verify.py", remix_arg=False),),
    # The loop has no knob-gated work: every setting costs the same, so these are the
    # settings the pressure render and fx:audit exercise hardest, not a costlier path.
    dear={"TIME": 127, "FDBK": 127, "SIZE": 127, "DCY": 127, "DRFT": 127, "MIX": 127,
          "BLND": 64, "DAMP": 0, "RATE": 127, "WIDE": 127, "LCUT": 0},
)
