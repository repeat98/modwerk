# USB Multi: testing

## This version on Modwerk's base

Not tested. 0.4.1-experimental has not been built with Modwerk's toolchain or run on Modwerk's Digitone II base yet.
Still to do, on a Digitone II with OS 1.12 and the base alone plus this module:

- build it from this folder and record the package's and the image's SHA-256;
- USB MULTI/MIDI chosen: the 42 inputs on a Mac and on an iPhone or iPad; a recording of busy patterns for at least
  an hour, checked for dropouts;
- switching between all four USB CONFIG choices, with the computer connected;
- USB AUDIO/MIDI, USB MIDI and OVERBRIDGE with the module present and not chosen: unchanged;
- a project save and reload, and a power cycle with USB MULTI/MIDI chosen;
- an OS transfer with Elektron Transfer after a long quiet spell (the case that crashed 0.3);
- the base's own events (draw, keys, encoders, settings) still working beside it;
- screenshots of SETTINGS > SYSTEM > USB CONFIG with the fourth item.

## Earlier runs, in Digiwerk builds (not this base)

0.3 and 0.4 ran on a Digitone II, OS 1.12, in Digiwerk builds (github.com/naturarum/dn2-cfw), linked with
Digiwerk's own elekloader core and its other mods. Tester: naturarum (the author).

0.4.1-experimental, the version here, is 0.4 with the fourth USB CONFIG item's callbacks rewritten for Modwerk: in
0.4 they were assembly modelled instruction for instruction on USB AUDIO/MIDI's own callbacks. YES, the turn and the
check box are now C in `um.c`, and the name is eight instructions of our own in `um_stubs.s`. Apart from that and
the comments, the code is 0.4's. The rewrite has not run on a unit yet.

| version | date | what was seen |
| --- | --- | --- |
| 0.3 | 1 and 3 November 2026 | 42 inputs on a Mac; with AUM on an iPhone, the phone picked up the new channel layout quickly. Three crashes in all: one when starting an OS transfer after the USB tests, one after a while of not playing, one not described. |
| 0.4 | 4 November 2026 | 42 inputs, recordings clean; about an hour of playing with USB MULTI/MIDI on, no lock. Seven other builds carrying it ran about a minute each. |

What 0.4 changed: 0.3's sender could write past its packet ring, after the stock rate estimate went wrong across a
pause longer than about one second with no other USB traffic (found by reading the code and by a host test under
AddressSanitizer). 0.4 keeps every packet inside its slot whatever the estimate says. Not shown to be the cause of
the 0.3 crashes, though it fits them; no crash has been seen with 0.4 so far.

## Host and emulator checks

In Digiwerk: a host test of the packing code under AddressSanitizer, and emulator boots of the builds. These are
for iteration only and qualify nothing.
