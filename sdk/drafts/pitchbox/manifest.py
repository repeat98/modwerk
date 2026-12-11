"""PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.

The track goes, at half scale, into a stereo ring in the FX2 slot's buffer. Two voices read it, each with two
crossfading heads whose delay sweeps at (1 - ratio) a sample (a delay-line pitch shifter): PTCH sets voice 1 from
-12 to +12 semitones and INTV voice 2, which VOC2 brings in for harmonies. FINE tunes both, DTUN detunes them apart,
JUMP makes voice 1 jump at random on the track's trigs (octaves, fifths and octaves, or minor pentatonic steps, more
often toward the top of each third of the knob), FDBK feeds the shifted sound back for rising or falling spirals (127 freezes them into a drone), TONE darkens it,
WIDE spreads the voices left and right, DLY2 delays voice 2 and MIX crossfades it with the dry track. MODE picks the
windows: SMTH (46 ms, for pads, vocals and bass), TIGHT (23 ms, for drums) or GRIT (12 ms, hard-switched, lo-fi), each
voice's window following its pitch within the mode (longer for small shifts and big drops, shorter for big upward
shifts); the DSP plays SMTH for a MODE word of 3 (the drafts' ARP). A waveform-matched splice keeps long notes steady.
On an FX1-sized slot it passes the track dry.

verify.py holds engine.asm (written by gen_engine.py) to reference.py's model bit for bit in dsp_host. Heard by the
author in RAM trials; not yet through the test procedure.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("pitchbox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED
D = dict(zip(_ref.KNOBS, _ref.DEFAULTS))

MODULE = Module(
    name="pitchbox",
    key="PITCHBOX",
    kind=Kind.DSP_EFFECT,
    doc="Pitch shifter and harmonizer on FX2: two voices, -12 to +12 semitones, feedback, random trig jumps and three windows.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; heard in RAM trials, not yet through the test procedure",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"PTCH",
        fullname=b"PITCHBOX",
        build_tag=False,
    ),

    params=(
        Param(b"PTCH", D["PTCH"], 25, active=True, formatter=W, labels=_ref.SEMIS,
              doc="voice 1's pitch: -12 to +12 semitones"),
        Param(b"FINE", D["FINE"], 128, active=True, formatter=P,
              doc="fine tuning of both voices: -50 to +50 cents, 64 in tune"),
        Param(b"INTV", D["INTV"], 25, active=True, formatter=W, labels=_ref.SEMIS,
              doc="voice 2's pitch: -12 to +12 semitones from the track (VOC2 brings it in)"),
        Param(b"VOC2", D["VOC2"], 128, active=True, formatter=P,
              doc="voice 2's level: 0 a plain shifter, 127 as loud as voice 1"),
        Param(b"FDBK", D["FDBK"], 128, active=True, formatter=P,
              doc="feeds the shifted sound back in: rising (pitch up) or falling (down) spirals; 0 off; 127 freezes the spiral"),
        Param(b"MIX", D["MIX"], 128, active=True, formatter=P,
              doc="a crossfade: 0 the dry track exactly, 64 both about 2.5 dB down, 127 the shifted voices alone"),
        Param(b"MODE", D["MODE"], 3, active=True, formatter=S, labels=_ref.MODE_NAMES,
              doc="SMTH 46 ms (pads, vocals, bass), TIGHT 23 ms (drums), GRIT 12 ms hard-switched; each voice's window follows its pitch"),
        Param(b"TONE", D["TONE"], 128, active=True, formatter=P,
              doc="darkens the shifted sound: a low-pass from 1 kHz at 0 to 18 kHz at 127"),
        Param(b"WIDE", D["WIDE"], 128, active=True, formatter=P,
              doc="spreads voice 1 left and voice 2 right; 0 both centred"),
        Param(b"JUMP", D["JUMP"], 128, active=True, formatter=P,
              doc="random pitch jumps for voice 1 on the track's trigs: 0 off; 1-42 octaves, 43-85 fifths and octaves, 86-127 minor pentatonic steps, each third from 1 trig in 8 to every trig"),
        Param(b"DTUN", D["DTUN"], 128, active=True, formatter=P,
              doc="detunes the voices apart, up to 30 cents each way, drifting slowly, for a doubler that breathes"),
        Param(b"DLY2", D["DLY2"], 128, active=True, formatter=P,
              doc="delays voice 2 up to 100 ms, for a slapback or echoed harmony; 0 on the beat"),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/pitchbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # 15,426 words from the FX2 slot's base: the ring (7,680 stereo frames), a 32-frame guard and a dummy frame;
    # it ends before +$3DFE, so Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.R),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/pitchbox/verify.py", remix_arg=False),),
    # No branch in the sample loop: every setting costs the same; these are the most audible extremes.
    dear={"PTCH": 24, "FINE": 127, "INTV": 0, "VOC2": 127, "FDBK": 127, "MIX": 127, "MODE": 0, "TONE": 127,
          "WIDE": 127, "JUMP": 127, "DTUN": 127, "DLY2": 127},
)
