"""SCAT JOHNSON -- a seeded scatter and beat-repeat effect for FX2 of any track.

The track's mono sum goes into a capture ring in the FX2 slot's buffer. The tempo word gives a 1/16-step grid,
re-anchored by the track's trigs (a trig word less than half a step into a step snaps the grid to it, later
counts as the next step). The seeded cycle lasts 16 steps or STPS in a step mode: at each step MODE and DENS decide whether an event
starts (EVEN spreads them like a Euclidean rhythm, RAND throws them, FILL leans them towards the cycle's end).
An event repeats the last SIZE of the track for LEN steps, each repeat a unit; seeded cards give a unit a pitch
(PTCH), a reversal (REV), a filter rung (FILT), a shorter gate (GATE, VARY) or an older slice (SWAP). SEED
changes every pattern, VARY how far the cards stray, MIX the blend. Swing and the pattern's own step wait for the
base step clock (issue #2491); until then the grid follows the tempo and the trigs. The transport comes from the
base's stream (stream.s, runtime.json: ot_dsp_effects): STOP ends the event, and the cycle starts at step 0 on the
first hit after it or as the transport runs, so PLAY always starts the same pattern.

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          Linked, MenuEntry, ModeView, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("scat_johnson_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, B, S, W = Formatter.PLAIN, Formatter.BIPOLAR, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="scat-johnson",
    key="SCAT JOHNSON",
    kind=Kind.DSP_EFFECT,
    doc="Seeded scatter and beat repeat on FX2: slices of the track repeated, pitched, reversed and filtered.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; on a unit: TESTING.md",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"SCAT",
        fullname=b"SCAT JOHNSON",
        build_tag=False,
    ),

    params=(
        Param(b"SEED", 0, 128, active=True, formatter=P,
              doc="the pattern: every value is another cycle of events and cards; the same seed always plays the same"),
        Param(b"DENS", 32, 128, active=True, formatter=P,
              doc="chance to start a repeat on a free step, from none to nearly every opportunity"),
        Param(b"SIZE", 3, 6, active=True, formatter=W, labels=_ref.SIZE_LABELS,
              doc="slice length at the tempo, 1/64 to 1/4: what one repeat replays"),
        Param(b"LEN", 0, 8, active=True, formatter=W, labels=_ref.LEN_LABELS,
              doc="how many steps an event lasts, 1 to 16, at least two slices; the slice repeats until it ends"),
        Param(b"GATE", 127, 128, active=True, formatter=P,
              doc="how much of each repeat sounds: 127 the whole slice, lower chops it short"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="how far an event replaces the track: 0 dry, 127 the repeats alone while one plays"),
        Param(b"MODE", 3, 6, active=True, formatter=W, labels=_ref.MODE_NAMES,
              doc="EVEN, RAND and FILL keep SWAP. E.STP, R.STP and F.STP give setup knob F to the cycle length"),
        Param(b"VARY", 32, 128, active=True, formatter=P,
              doc="how far the cards stray: longer events, shorter gates; 0 every repeat alike"),
        Param(b"PTCH", 64, 128, active=True, formatter=B,
              doc="pitched repeats: left of centre drop a fourth or an octave, right rise a fifth or an octave; the further, the more of them"),
        Param(b"REV", 0, 128, active=True, formatter=P,
              doc="how many repeats play backwards: 0 none"),
        Param(b"FILT", 64, 128, active=True, formatter=B,
              doc="a filter that closes repeat by repeat: left low-pass, right high-pass, centre open"),
        Param(b"SWAP", 16, 128, active=True, formatter=P,
              doc="original modes pick older slices. In the STP modes turn F to choose 1 to 64 steps"),
    ),
    mode_slot=6,
    mode_views=tuple(ModeView(i, names={11: b"SWAP" if i < 3 else b"STPS"}) for i in range(6)),

    dsp=DspSection(
        asm="modules/scat-johnson/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # The transport for the DSP: one halfword each way through the base's stream (USB only: the package requires
    # the base's program areas).
    linked=(Linked("scat_johnson", "modules/scat-johnson/panel.s", cpu="5475", dram=True),),
    # 15,870 words from the FX2 slot's base, ending at +$3DFD: Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.R),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/scat-johnson/verify.py", remix_arg=False),),
    # every step an event, the shortest slices, the longest events, every card dealt, full wet
    dear=dict(zip(_ref.KNOBS, _ref.DEAREST)),
)
