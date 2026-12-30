"""Bounce In Place -- bounce tracks in place into the active track's Flex recording.

DOWN+REC (or FUNC+PART > BOUNCE) opens BOUNCE; trig keys 1-8 pick tracks to
merge, YES records one pattern pass with the track's own recorder (SRC3 = the
track) or, merged, with CUE. Stock ends the take; Bounce then makes the track
FLEX on its recorder buffer with one trig on step 1, FX off, merged tracks
muted; stock saves the take as a WAV and loads it into a Flex or Static slot
(the track's own when nothing else uses it), which the track then plays.
UNDO restores the Part bytes, the pattern record, the mutes and a reused
slot's file. CLEAN BOUNCES deletes the project's unused bounces after a YES;
SECURE BOUNCES moves 0.4.0 takes off the recorder buffers into Flex slots.
While BOUNCE is open or armed, trig keys 1-8 show the merge in stock's timed LED bytes.

No stock site is patched: the module reads the base's key, tick, draw and
encoder events and adds a row to the Part Edit window (runtime.json). It
calls stock's recorder mailbox (0x40005178), Part paste (0x40029a4c), track
write (0x40029754) and machine transition (0x400972fc). Read from octabam's
firmware notes and partly measured in the emulator (TESTING.md); the module
0.3.0 ran on one MKII in a RAM trial (TESTING.md). bounce.c is the source; generate.py writes
unit.s.
"""

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

MODULE = Module(
    name="bounce",
    key="BOUNCE",
    kind=Kind.CF_PATCH,
    doc="Bounce In Place: record tracks for one pattern into the active track and make it a Flex or Static machine playing the take.",
    category=Category.TRACK, author="seniorspiz", author_url="https://github.com/seniorspiz",
    proof=Proof.UNTESTED, proof_note="0.4.0 ran on one MKII in a RAM trial (developer's report); 0.5.0 (slots, CLEAN BOUNCES) in the emulator only.",
    linked=(Linked("bounce", "modules/bounce/unit.s", cpu="5475", dram=True),),
    gates=(Gate("modules/bounce/verify.py", remix_arg=False),),
)
