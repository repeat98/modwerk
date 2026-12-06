"""VCA COMP -- a per-track compressor in the manner of a 1970s VCA studio compressor, for FX1 or FX2 of any track.

One true-RMS detector (a one-pole on the mean square, 36 ms) sets the gain, so attack and release follow the music:
there are no ATK or REL knobs. THRS and RATI act in the log domain, KNEE picks a hard or a 10 dB soft knee, OUT
is the make-up gain and MIX blends in the dry signal (0 is the input bit for bit). KEY takes the detector from
another track through the Modwerk base's key bus, read only; while the bus is not live on its core the track keys
itself.

A buffer-free insert (no allocator, no bus role, no absolute Y but the key bus's words, read only), so it runs on
FX1 or FX2 of any track and on both cores. State lives in its own r7 block, $00-$07, which init clears. verify.py
holds engine.asm to reference.py's model bit for bit in dsp_host. Not run on a unit yet.

Idea: MaMarko (braikomarko-hub), octabam's VCA160. This is Modwerk's own implementation.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, S = Formatter.PLAIN, Formatter.STEPPED

# KEY's labels. The track names carry a space each side, as RINGMOD SC's do: drawn centred like "T1", and the
# package's string table then repeats no stock list (module_packages.py's stock-free scans).
_KEYS = ("SELF",) + tuple(" T%d " % n for n in range(1, 9))

MODULE = Module(
    name="vca-comp",
    key="VCA_COMP",
    kind=Kind.DSP_EFFECT,
    doc="Per-track VCA-style compressor: RMS detector, THRS, RATI, OUT, KEY, MIX and a soft KNEE.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host (TESTING.md); not run on a unit yet.",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"VCAC",
        fullname=b"VCA COMP",
        build_tag=False,
    ),

    params=(
        Param(b"THRS", 96, 128, active=True, formatter=P,
              doc="threshold: -50 dB at 0 to 0 dB at 127, the key's RMS against a full-scale square; 96 is -12 dB"),
        Param(b"RATI", 64, 128, active=True, formatter=P,
              doc="ratio: 1:1 at 0, 2:1 at 64, 4:1 at 96, a limiter at 127"),
        Param(b"OUT", 64, 128, active=True, formatter=Formatter.BIPOLAR,
              doc="output gain: -20 dB to +20 dB, 0 dB in the middle"),
        Param(b"KEY", 0, 9, active=True, formatter=Formatter.WIDE_STEPPED, labels=_KEYS,
              doc="what the detector listens to: SELF, or T1-T8 through the base's key bus (SELF while it is off)"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="dry to compressed; 0 is the input untouched, 127 fully compressed"),
        Param(),
        Param(b"KNEE", 1, 2, active=True, formatter=S, labels=("HARD", "SOFT"),
              doc="HARD starts at the threshold; SOFT eases in over 10 dB around it"),
        Param(), Param(), Param(), Param(), Param(),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/vca-comp/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y it writes; the key bus is read only
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/vca-comp/verify.py", remix_arg=False),),
    # The cost does not depend on the knobs but for KEY (a bus key reads Y instead of the input: the same count)
    # and the knee branch, which the gain target runs once a call.
    dear={"THRS": 0, "RATI": 127, "OUT": 127, "KEY": 0, "MIX": 64, "KNEE": 1},
)
