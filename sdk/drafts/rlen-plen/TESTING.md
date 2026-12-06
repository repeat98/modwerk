# RLEN PLEN testing

## On the unit

Not tested as a Modwerk build. Planned with the owner's unit: one PLEN take at 1X and 1/2X, a PER TRACK pattern, a save and reload of the Part, and the same with Recorder Loop Fix chosen beside it.

Upstream (octabam, reported, not observed here): cursory testing on the author's MKII, 16 Oct 2026.

## Stock flows

Not tested. To compare with and without the module: RLEN 1..64 and MAX takes, and loading a Part saved with PLEN on a unit without the module (it should read MAX).

## verify.py

Run 6 Dec 2026 on macOS, m68k-elf binutils from Homebrew:

- plen_cave.s links at 0x400d7980 to the author's 298 bytes (SHA-256 71034f88…7ab0): pass.
- The cave's length arithmetic, for every tempo24 from 720 to 7200 (30 to 300 BPM), length 2..64 and every scale: within half a sample of T x 2,646,000 / tempo24, no 32-bit overflow: pass.

## Performance

Not measured. The cave runs once per recorder arm and once per RLEN redraw; nothing runs every frame.
