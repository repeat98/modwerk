# RLEN PLEN

Version 0.1.0-experimental · by Sam Banks (GitHub sambanks) · imported from octabam · a draft, not tested on a unit as a Modwerk build yet.

## Overview

RLEN PLEN adds a value past MAX to the RLEN row of RECORDING SETUP, drawn PLEN. With it, a recording lasts exactly one loop of the track's pattern, at the track's own scale and the project tempo. With TRIG ONE and QREC PLEN, one press records the next pass and stops.

Stock RLEN counts master-clock 16ths and stops at 64, so a track at 1/4X cannot record its own 16-bar pattern at a fixed length. MAX has no length: it ends at the next recorder trig, which is why a manual loop needs TRIG ONE2 and a second press.

## Controls

No new control. RLEN gains one value after MAX: PLEN. RLEN 1..64 and MAX are unchanged.

## Usage

1. Open the track's RECORDING SETUP page and turn RLEN past MAX to PLEN.
2. Set TRIG to ONE and QREC to PLEN.
3. Start a recording once while the pattern plays (one recorder key press): the recorder records the next full pass of the pattern and stops.
4. Set RLEN back to 1..64 or MAX for stock behaviour.

## Quick tutorial

1. Make a 16-step pattern, set its scale to 1/2X, and set RLEN to PLEN, TRIG ONE, QREC PLEN.
2. Arm one recording while it plays: the take is one full pass, 32 master steps long.
3. Change the scale or the tempo and record again: the take follows.
4. Set RLEN back to a number or MAX to get stock behaviour.

## Compatibility and limitations

- How long one loop is: the playing pattern's length and scale, or in PER TRACK mode the recording track's own length and scale. The master length is not considered.
- A Part saved with RLEN PLEN reads as MAX once the module is removed: the stock part check rewrites it on the next bank load. RLEN 1..64 and MAX parts load unchanged either way.
- Recorder Loop Fix works on the same recorder arm path, a few instructions later. A PLEN take skips its spacing correction (that correction is for recordings that follow each other on every pass). The two change different bytes and can be chosen together; test them together.
- Not measured upstream: the drawn PLEN text and a manual REC press (the length path was run with a sequencer recorder trig, which takes the same route).

## Tests and measurements

Not tested on a Modwerk unit yet. Upstream, as reported by the author and not observed here: cursory testing on his MKII (octabam, 16 Oct 2026). verify.py pins his cave's bytes and checks its length arithmetic. See [TESTING.md](TESTING.md).

## Authorship and licences

Sam Banks wrote RLEN PLEN in octabam: the cave (plen_cave.s), its research and the original manifest. Modwerk imports his plen_cave.s and README (upstream/README.md) unchanged from sambanks/octabam at ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2, under his MIT licence, kept in LICENSE. `import-record.json` lists each file with its SHA-256.

What Modwerk changed: manifest.py is his manifest in Modwerk's form, with every stock site named only by address, length and SHA-256, and octabam's registry and evidence fields left out. verify.py is Modwerk's.

## Screens and audio

None yet.

## Develop

- Check it: `npm run module:doctor -- --draft rlen-plen` and `python3 -B verify.py`.
- Hear it: `npm run module:dev -- rlen-plen` builds it and tries it on your unit over USB.
- Before you change the cave: the traps in sdk/octabam/AGENTS.md.
