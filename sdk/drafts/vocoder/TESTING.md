# Vocoder testing

Port of octabam `modules/vocoder` at `ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2`. Emulator runs only; nothing below ran on a unit under the Modwerk base.

## On the unit

Not tested under the Modwerk base. Planned for 7 December 2026.

Upstream's own reports, from octabam's README (the author's MKII, octabam images, not Modwerk evidence): T4 and T8 vocode cleanly with no clicks at trigs, T1, T3 and T7 pass dry, a NEIGHBOR on T2 vocodes T1's drums, T2 and T4 together stable for several minutes (11 Oct 2026); a third VOCODER on one core overran it (4 Oct 2026); on T1 it put left-only click bursts into the main out (5 Oct 2026).

To check on the unit: it runs on T2/T4/T6/T8 FX2 and is dry elsewhere; two on one core play together; FX1 FILTERs beside two VOCODERs on a core; Part and pattern switches; save and reload; the CPU price (`npm run device:price`).

## Stock flows

Not tested. It is an FX2 insert with no ColdFire code, hooks or UI claims.

## Sound quality

`python3 verify.py` (6 Dec 2026, dsp_host from octabam's vendor tree, synthetic image): every gate passes. The output is within -57 to -64 dB of the author's float reference in level and error, silence gives silence, the carrier is below -136 dBFS 0.3 s into a pause, a centre sine keeps its band 18.6 dB above the neighbours, NOTE, BEND, SCAL, KEY and RANG land on the right pitch, scene jumps land through the 8 ms de-zipper, it runs only at r7 0x6500 and 0x6b00 and is an exact dry pass elsewhere, no write over a loaded module, the nine renders upstream recorded hash bit for bit the same, and (a Modwerk addition) the output is the same with the state block and its Y slot filled from two different garbages before init.

Aliasing, DC and clipping: `npm run fx:audit` not run. The author's figures (DESIGN.md and upstream README, from the float reference, not re-measured here): aliasing in the bands 53 dB under the carrier's harmonics at the top of the pitch range, 61 dB at C6.

## Performance

Executed instructions a sample in dsp_host (not chip cycles), one instance at r7 0x6500, 16-frame blocks, 2,000 blocks of noise, verify.py's synthetic image: **764.1** worst block (753.1 mean) at the defaults and at every knob's dearest setting, **775.1** with a trig split at frame 1.

Against the design target, stock SPRING REV at its worst: 257.5 unsplit and 314.2 split in the same kind of count (vibrato/TESTING.md, 17 Nov 2026, Modwerk's benchmark on the stock image; not matched to this run). VOCODER is about **3.0x SPRING REV unsplit, 2.5x split**: substantially over the target, and it needs the owner's review. Upstream's own figures: 760 cycles a sample static (`make cycles`), about 850-940 on the chip by the author's estimate (displaced moves at about 4 cycles); two per core fit beside four FX1 FILTERs in 3,120, a third did not.

Not measured: chip cycles on both cores under the Modwerk base, the CPU price, evidence/performance.json (`npm run perf:audit`).
