"""LFO VIEW -- LFO dials on the Track Parameter pages, and [UP]/[DOWN] + a knob for the speed and depth of its LFOs.

No stock site is patched. The Modwerk base delivers every composed frame,
key, encoder turn and UI tick to the installed modules (runtime.json:
module_draw, module_key, module_enc, module_tick), raised from elekloader
core's ev_draw, ev_key, ev_enc and ev_tick, the events the elekloader
original subscribed. module_draw adds the dials to the frame stock composed;
module_key takes [UP]/[DOWN] on a Track Parameter page, trigs 11-13 while
one is held, and [YES] in LFO SETUP; module_enc takes knobs A-F while
[UP]/[DOWN] is held and writes SPD / DEP through stock's page-1 writer
0x40054cd8; module_tick closes LFO SETUP and opens the parameter's page
through stock's key handler 0x40031734 after a [YES], and paints the trig
LEDs while [UP]/[DOWN] holds them (stock's LED layer set aside meanwhile).
An ot_settings row (LFO VIEW: OFF, ON) starts OFF.

Ported from the author's elekloader mod (obbiie-lfoview 0.8, OBBIIE-OS LV8,
run on the author's MKII). The original's NONE value for PMTR (its detours
at 0x4000d03e, 0x40003ca4 and 0x4003bf64, its pokes and PMTR page map) is
left out of this version. The Modwerk package itself is untested on a unit.
The host gate runs lfo_view.c against a model of the memory it reads.
"""

from remix.schema import Category, Gate, Kind, Module, Proof

MODULE = Module(
    name="lfo-view",
    key="LFO VIEW",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,  # display group "machines and the sequencer"; the site category is system
    author="obbiie",
    author_url="https://github.com/obbiie",
    proof=Proof.UNTESTED,
    proof_note="Host gate only (verify.py); the Modwerk package has not run on a unit yet.",
    doc="LFO dials on the Track Parameter pages; [UP]/[DOWN] + a knob sets its LFOs' speed and depth.",
    gates=(Gate("modules/lfo-view/verify.py", remix_arg=False),),
)
