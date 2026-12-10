"""ECHO HALL -- a delay running into a slowly drifting figure-of-eight reverb, for FX2.

One effect: the echoes feed the hall; DLY and REV send into the delay and the hall, which ring out.
Main page: TIME, FDBK, DLY / BLUR, DCY, REV, all lockable. SETUP: (empty), (empty), (empty) /
WIDE, LCUT, DAMP. Two oscillators with a random wander move every hall line and the
damping a little, at a fixed depth and speed, so the tail does not repeat. The tank runs at 22.05 kHz; the dry
frames pass untouched. generate.py writes echohall.asm.
"""

from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate,
                          Harness, Kind, MenuEntry, Module, Param, Proof, YBase)

# A plain 0..127 knob (both formatter words 0) whose FUNC + turn stops at 0, 64 and
# 127: stock's three-stop edit handler, written on every knob so none depends on what
# the donor's slot carries (docs/module-guides/effects.md, Traps).
K = dict(formatter_word=0, widget_word=0, word_12a=0x400328e4)
# SETUP's first three slots are empty: the hall always has its full size (its line reads need no interpolation).
# TIME's six notes, each over a sixth of 0..127: a MIDI CC sweeps them all (a 6-value select took CC 5..127 as its
# last note, 2026-12-09), and the panel shows the note's name on every value.
NOTES = ("1/16", "1/8T", "1/8", "1/8.", "1/4", "1/4.")
BLANK = Param(b"", 0, 128, active=False, formatter=Formatter.PLAIN)

MODULE = Module(
    name="echohall",
    key="ECHOHALL",
    kind=Kind.DSP_EFFECT,
    doc="Delay into a slowly drifting figure-of-eight reverb: time, feedback, decay, drift, blend.",
    category=Category.TRACK, author="GnocchiBalboa", author_url="https://github.com/GnocchiBalboa",
    proof=Proof.UNTESTED, proof_note="in development; no module behaviour has been verified",
    menu=MenuEntry(fx2_id=0x07, donor_desc=0x400d58b8,   # DARK REV's descriptor, every field written
                   abbr=b"ECHL", fullname=b"ECHO HALL", build_tag=False),
    params=(
        Param(b"TIME", 117, 128, True, formatter=Formatter.WIDE_STEPPED,
              labels=tuple(NOTES[v * len(NOTES) // 128] for v in range(128)),
              doc="the echoes repeat on this note at the project's tempo, both sides together; halved past 1.29 s; longer than 600 ms the tape slows and darkens"),
        Param(b"FDBK", 50, 128, True, doc="repeats: up to 0.92 of each repeat goes round again at 110; above it on to 0.995, ringing on for minutes", **K),
        Param(b"DLY", 0, 128, True, doc="send into the delay: what is in it rings out when DLY comes down; 0 sends nothing", **K),
        Param(b"BLUR", 0, 128, True, doc="speeds the drift up into the audible: the hall turns dense and metallic, like a swarm; 0 keeps the slow drift", **K),
        Param(b"DCY", 50, 128, True, doc="hall decay: a very short room at 0, tens of seconds at 127", **K),
        Param(b"REV", 0, 128, True, doc="send into the hall, echoes included: what is in it rings out when REV comes down; the dry signal always stays at full level", **K),
        BLANK,
        BLANK,
        BLANK,
        Param(b"WIDE", 63, 128, True, doc="stereo width of the hall, from mono to full; the echoes are mono", **K),
        Param(b"LCUT", 80, 128, True, doc="removes lows from what enters the delay and the hall, 30 Hz to 7 kHz", **K),
        Param(b"DAMP", 15, 128, True, doc="how quickly the hall and the repeats lose their highs", **K),
    ),
    dsp=DspSection(asm="modules/echohall/echohall.asm", priority=18,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER,
                   r7_latch_slot=None, gate_label=None),
    # The ring stops at +$3DFD of the 16K FX2 slot: Sidechain Compressor keeps its cross-core
    # key window in the last $202 words of the bank-track-3 slots (issue #696).
    claims=Claims(stock_instance_buffer=True, buffer_words=15870),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/echohall/verify.py", remix_arg=False),),
    # Only TIME gates work: past 600 ms the tape slows (its divide) and the filter is in, the dearest path.
    dear={"TIME": 127, "FDBK": 127, "DCY": 127, "REV": 127,
          "DLY": 127, "DAMP": 0, "WIDE": 127, "LCUT": 0},
)
