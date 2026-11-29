"""SEQ POS -- sequencer position as LFO PMTR destination SPOS (index 37).

USB (MOP-48 / MOP-61): runtime.json contributes sp_lfo_pmtr to ot_lfo_pmtr_dest
(order 80). Alone-sink count/formatter/beq/lea are base-owned after #21/#23/#25.

Audio-step remap: upstream main still reserves hook index 64 as ot_reserved_64
for ev_audio_step (#2271 was folded then reverted from the 0.8.4 base). This
listing therefore claims no Detour at 0x400a2d6a (Play Modes 0.2.1 still owns
that site) and does not subscribe replaces for a missing site hook. unit.s
keeps sp_ev_audio_step / sp_audio_step for the follow-up that subscribes once
ev_audio_step lands with a Play Modes release. compatibility.conflicts still
lists playmodes so the configurator never co-selects them for step remap.
MOP-195: toast builders + module_key/module_enc in runtime.json.
"""

import os

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__))).replace("\\", "/")

MODULE = Module(
    name="seq-pos",
    key="SEQ POS",
    kind=Kind.CF_PATCH,
    doc="Sequencer position as LFO PMTR destination SPOS (index 37); audio_step remap waits for ev_audio_step.",
    category=Category.MACHINES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    proof_note=(
        "Guards filled from local 1.40C. MOP-61 lea-free contribute (SPOS 37). "
        "No 0x400a2d6a Detour on this listing — Play Modes owns the site until "
        "ev_audio_step (#2271 / ot_reserved_64) lands. Conflicts: playmodes. "
        "Catalog-pinned MOP-248; jump-colour Unproven/waived mop243."
    ),
    linked=(Linked("unit", f"{_HERE}/unit.s", cpu="5475", dram=True),),
    detours=(),
    gates=(Gate("modules/seq-pos/verify.py", remix_arg=False),),
)
