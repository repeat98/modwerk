# Digitakt II base 1c2c2016: linked-voices fixes, shared level, chord recording, restored sounds

The Digitakt II Modwerk base (OS 1.17) this pull request's source builds: **1c2c2016**. The release step (the binding, the vendored package and the pin) is not part of it: it is done once, on the combined build of the next release (owner, 30 November 2026), so `base-binding.json` still names `948be0c4`. It is `base/digitakt-ii-next` with the hold-back of chord recording (`e18ca55eb`) reverted, plus #2204 and the restore of a voice track's own sound. Over `948be0c4` it adds:

- the linked-voices fixes of #2204: the VOICES row's icon and a label that follows the track, voice tracks that always load the lead's sound, and former voices that keep the lead's machine until their own note (`VOICES.md`, Which sound a voice loads, Leaving a group);
- the lead's track level shared with its voices (#2204);
- chord recording (#2138): live recording puts each chord note on the track that plays it, and voice tracks' own steps play with a copy of the lead's sound;
- a voice track's own sound, machine and pattern-track settings kept while linked and put back at VOICES 1.

Built by `machine:base -- digitakt-ii --write` with the reviewed toolchain (GCC 16.2.0, binutils 2.47, Elekloader kit `3b31ef3`): 18,852 bytes `.run`, 30,732 bytes `.bss` (17.7 KB of it the kept sounds), 48 sites (the live-record site `0x40048fb2` added).

## Checks

On a unit (hands and ears, @Claptom-music's Digitakt II, OS 1.17, over USB), reported by the tester. Both images carry this base byte for byte with the Morpha module (an added machine) on the lead:

| Image | Result |
|---|---|
| `b8cff950` | Pass: VOICES 3 with Morpha leading, chords, VOICES 1: tracks 2 and 3 return to their own machines and sounds. Chord recording, the shared level and POS as before. |
| `2b4850e1` (with Morpha's later POS fixes) | All pass: POS through a stereo sample, built-in waves, chords with VOICES 3 and back to 1 (own machines and sounds), the shared level, live chord recording. |

The same parts on earlier images of this work: the #2204 fixes on `b6ee842b` (all pass) and the shared level on `094b8a09` (pass); chord recording on `800a4a6f` (all pass). The records are in `VOICES.md`.

Emulator (coupled ColdFire and sound chip, panel probe): every track at 1 plays the first note identical sample for sample to `27dfadf8`'s; a chord held while VOICES drops ends on every track; after VOICES 3, 1, 3 the voices hold the lead's values; tracks 2 and 3's machine type bytes go 0, 9 (linked), 0 (back at 1); a chord with the lead's LEVEL at 0 is silent.

Not checked on a unit: MIDI chords (sounded odd on `27dfadf8`, a recording is to come), a muted lead played from the keys against stock, two machine modules at once, a project saved while tracks are linked (keeps the copies, by design).

`npm run test:procedure` was not run: the Digitakt II steps it would add (USB link, soak, price) do not exist yet, as for `948be0c4`.

## Release

None here. Once #2204, this, #2445 and #2446 are on `base/digitakt-ii-next`, the combined base is recorded once by `machine:base -- digitakt-ii --write`, vendored and pinned, and its exact image runs one unit round.
