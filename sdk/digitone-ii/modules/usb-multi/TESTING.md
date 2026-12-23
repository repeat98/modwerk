# USB Multi: testing

## This version on Modwerk's base

Built with Modwerk's pinned toolchain (the isolated Docker build): `usb-multi-0.4.1-experimental-os1.12.elemod`,
SHA-256 `af6d8fbc94f15171c9efd8ed4f33a2c382aee1a38554b9248a10a3fcc40dcebf`. Linked with Modwerk's Digitone II base
(`base/digitone-ii-next` at `c69793f8e`) and stock OS 1.12, alone, into the test image MW41, SHA-256
`af0671ed337595ca8b4900e0c3ff83c7aa10c3e62d6f18e1c3263b0891bd52f5`.

| date | build | tester | as reported |
| --- | --- | --- | --- |
| 30 November 2026 | MW41 on a Digitone II, OS 1.12 | naturarum (the author) | "ok mw41 flashed and working". No per-test results were reported. |

Not reported yet, on that build:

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
the comments, the code is 0.4's. The rewrite ran on a unit on 30 November 2026, on Modwerk's base (above).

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
