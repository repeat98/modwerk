"""DUCK — clocked stereo gain reduction in either track insert."""
from remix.schema import (BusRole, Category, DspSection, Formatter, Gate, Harness,
                          Kind, Linked, MenuEntry, Module, Param, Proof, YBase)

P = Formatter.PLAIN
MODULE = Module(
    name="duck", key="DUCK", kind=Kind.DSP_EFFECT, category=Category.TRACK,
    author="louiskoehler", author_url="https://github.com/louiskoehler",
    doc="Duck stereo audio on the track grid and return along an S-curve.",
    proof=Proof.RENDER, proof_note="DSP host render and synthetic timing tests. See TESTING.md for hardware coverage.",
    menu=MenuEntry(fx2_id=0x0a, donor_desc=0x400d58b8, abbr=b"DUCK",
                   fullname=b"DUCK", build_tag=False),
    params=(
        Param(b"AMT", 80, 101, True, P, doc="Gain reduction in percent. 0 passes dry."),
        Param(b"HOLD", 1, 101, True, P, doc="Percent of each cycle held at the selected reduction. AMT 100 mutes immediately."),
        Param(b"REL", 60, 101, True, P, doc="Percent of the interval for the S-curve return."),
        Param(b"RATE", 1, 3, True, Formatter.STEPPED, labels=("1/8", "1/4", "1/2"),
              doc="Repeat every two, four or eight track steps."),
        Param(b"KEY", 0, 9, True, Formatter.WIDE_STEPPED,
              labels=("OFF",) + tuple(f" T{i} " for i in range(1, 9)),
              doc="OFF repeats on the grid. T1 to T8 follow audio attacks. See MUTE in FX SETUP."),
        Param(b"THR", 0, 128, True, P, doc="Minimum key peak in 128ths of full scale, minimum 2."),
        Param(b"MUTE", 0, 2, True, Formatter.STEPPED, labels=("ON", "OFF"),
              doc="ON blocks new hits from muted keys. OFF follows their pre-FX audio. Solo exclusions always apply."),
        *(Param(b"", 0, 128, False, P) for _ in range(5)),
    ),
    dsp=DspSection(asm="modules/duck/engine.asm", priority=10,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER),
    linked=(Linked("duck", "modules/duck/clock.s", cpu="5475", dram=True),
            Linked("duck_panel", "modules/duck/panel.s", cpu="5475", dram=True)),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/duck/verify.py", remix_arg=False),),
    dear={"AMT": 100, "HOLD": 5, "REL": 95, "RATE": 0},
)
