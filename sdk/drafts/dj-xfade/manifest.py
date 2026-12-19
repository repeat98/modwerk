"""DJ XFADE -- the stock crossfader fades between two groups of audio tracks and inputs.

PROJ > MODWERK > SETTINGS > DJ XFADE puts each of T1-T8 and the inputs AB and CD in
GROUP A, GROUP B or NONE and picks the curve (EQUAL POWER, LINEAR, CUT). The fader
then fades group A out as group B comes in, on top of the scene morph, which runs
as stock. With nothing grouped (a new unit) the module rests and changes nothing.

Stock code it reaches: none by its own detour. It subscribes to the base call hook
ev_level_page (proposed, not yet in a base): the audio frame's level page builder
(0x4000d1a6), at the point Output Matrix detours today (0x4000d1ea, after halfword
$29 is stored). There each slot's MAIN level word (page halfword 4k+1) is final,
mutes and solos included (0x40004db8 wrote it from 0x4000d0de; octabam
docs/firmware/STEM_REC.md 18.1, Output Matrix's matrix.s). The module scales the
grouped slots' words by a Q15 curve table; the DSP squares each word and ramps
every change (STEM_REC.md 18.2-18.3), so the cue sends, FX, recorder track taps and
the bus levels are untouched and a fade needs no smoothing on the ColdFire.

It reads the crossfader position, the long at 0x460d16c8 (0..127; 127 plays the
scene at A's side: octabam docs/firmware/MIDI.md, "Morph arithmetic"). Settings
are one saved word kept by the base's ot_settings table.

Proof: host-tested only (verify.py: curves, groups, clamps, untouched words, the
settings page). The hook site, the fader's direction and the sound are not yet
checked under the ColdFire port or on a unit.
"""

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

MODULE = Module(
    name="dj-xfade",
    key="DJ XFADE",
    kind=Kind.CF_PATCH,
    doc="The crossfader fades group A out and group B in (T1-T8, inputs AB and CD); EQP, LIN or CUT.",
    category=Category.PARTS, author="ivanfrency", author_url="https://github.com/ivanfrency",
    proof=Proof.UNTESTED, proof_note="Host-tested logic; waits for the base hook ev_level_page.",
    linked=(
        Linked("djxfade", "modules/dj-xfade/dj_xfade_core.s", dram=True),
    ),
    detours=(),
    pokes=(),
    gates=(Gate("modules/dj-xfade/verify.py", remix_arg=False),),
)
