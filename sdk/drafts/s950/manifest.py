"""S950 -- a track machine: the track's Flex sample at an early sampler's word length and storage rate.

Stock's FLEX reader plays the sample; the machine's render crunches the source
PCM in the frame packet before the DSP repitches it (SRR: sample-and-hold,
BITS: 4 to 16). SRC slots 4 and 5 hold SRR and BITS instead of RTRG and RTIM.

No stock code is patched: the machine joins the base's machine list and START
dispatch through runtime.json (ot_machines, ot_machine_starts).
"""

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

MODULE = Module(
    name="s950",
    key="S950",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="repeat98",
    author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED,
    proof_note="Host gate on the engine only; not run in the emulator or on a unit.",
    doc="Track machine: a Flex sample at 4 to 16 bits and a lower storage rate, before the repitch.",
    linked=(
        Linked("s950", "modules/s950/s950_core.s", cpu="5475", dram=True),  # the filter uses the EMAC
    ),
    gates=(Gate("modules/s950/verify.py", remix_arg=False),),
)
