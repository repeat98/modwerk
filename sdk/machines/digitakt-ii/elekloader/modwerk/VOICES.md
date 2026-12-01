# Linked voices (Digitakt II OS 1.17)

A lead track plays its notes on the tracks after it, so notes overlap instead of cutting each other off, and live or MIDI chords sound on several tracks at once. The base owns it: every machine, stock or added by a module, plays this way, and no module carries voice allocation of its own. Code: `voices.c`, `voices-entry.s`; the frame entry in `mixer-entry.s` calls `core_voice_frame`.

## What the musician does

SETTINGS shows a row named after the track you are on, `T1 VOICES` to `T16 VOICES`, from 1 (stock) to 8: its icon in the stock rows' icon place, the count, then the label. LEFT and RIGHT change it. With 3 on track 1, tracks 1, 2 and 3 form a group: each new note track 1 plays goes to the first of them, from the lead on, that holds no note, so the lead takes a chord's first note (the trig keys send a chord from the lowest note up); with all three busy, to the next one in turn.

- The voice tracks belong to the lead while linked: they play the lead's sound with its machine, with each trig's own locks, and follow knob turns made on the lead. Their own trigs are silent while linked (the base sends their notes to no track), so their own machine never sounds between or after the lead's notes. Their own sounds, trigs and pages are not changed: back at 1 they play as before.
- A muted lead's notes are dropped where they reach the base (on a unit a muted lead still sounds from the keys: see Open). A muted voice track is skipped.
- The lead's track level (LEVEL, the mixer) is the group's: the voices take it each frame (`0x80003340 + 2 t`, the level the sound chip gets; the kit keeps each track's own at `+0x14 + 2 t`), and a track that leaves the group gets its own back. Emulator (Morpha, VOICES 3, track 1's LEVEL at 0, a three-key chord): silent, where the build without it still played tracks 2 and 3; the same chord with LEVEL untouched plays both voices. On a unit (Claptom-music, 26 November 2026, image `094b8a09` with chord recording and Morpha): the chord follows the lead's LEVEL and its mixer volume, and tracks 2 and 3 return to their own levels at VOICES 1; passed again on `2b4850e1`.
- A track that is already a voice of an earlier lead leads nothing, and a group ends at track 16.
- Lowering VOICES while notes ring: a track that leaves the group keeps the lead's machine, and the note it holds ends there with the lead's sound, until it plays a note of its own, which loads its own sound.
- The setting is the project's: saved with it (project archive tag `VOC1`), reset to 1 everywhere by a project saved without it.

The DT2 sequencer keeps one note per trig, so a pattern cannot hold a chord on one track; linking gives overlapping tails from the sequencer and chords from the keys and MIDI.

## How it works

**Notes.** Every note the stock OS plays, from the sequencer, the trig keys or MIDI, reaches the frame interrupt as a 0x6c-byte record on the note scheduler's list (inserted by `0x4013a98c`, or `0x4013aa66` for a note due now). The frame takes the due records one by one in its note loop: at `0x4002dff4` it loads the next record from its frame (`fp - 100`) and tests it. The base's `jsr` replaces those 6 bytes (SHA-256 `03aea46e…`); `core_voice_event` may change the record's track (`+0x10`) before stock reads it at `0x4002e1b4`.

Record fields (sequencer constructor at `0x400d6d24`; the frame's note handling from `0x4002e1b2`):

| Offset | Meaning |
| --- | --- |
| `+0x00` | kind: 0 and 1 take the note path, 2-8 are transport, pattern and parameter events |
| `+0x04` | 1 for a note-on |
| `+0x10` | track, 16 for none |
| `+0x14` | the note's source (1 for the sequencer) |
| `+0x1c`, `+0x20` | the trig's lock rows and its row index (-1 for none); the pitch is byte 2 of that 6-byte row, or of the record's own row at `+0x24` |
| `+0x2c` | the pattern track |
| `+0x3c`, `+0x40` | the sound the note plays: the kit's track sound (`kit + 0x34 + 0x450 * track`) or a sound lock's |

Because the record names its sound, a note moved to another track plays the lead's sound there. Stock keeps per track the source and pitch of the note it holds (`0x47db4310`, `0x47db4560`, cleared by the note-off that matches both), so the base sends a note-off to the group's track that holds that source and pitch, and prefers a track whose source word is 0 for a note-on.

**Knobs.** The per-track parameter targets are 71 int16 a track from `0x80003362` (142 bytes a track; the smoother at `0x400d9406` follows them each frame from `0x80003340`). A note-on loads the note's sound and locks into its track's targets. Once a frame, before the transfer, `core_voice_frame` compares the lead's targets with the last frame's and copies the values that changed to its voice tracks. In a frame where a sequencer note stayed on the lead, it only takes the lead's new values, so a trig lock on the lead does not spread to the voices; notes from the keys or MIDI carry no locks and never hold a turn back. As a safety net, each frame one voice track of the group that holds no note is copied from the lead in full, so the next note there starts from the lead's settings. Found on a unit (Morpha, build `e6ffc45b`): while chords were played and knobs turned, later chord notes no longer sounded like the lead; the frames skipped for every lead note had swallowed turns.

**Sound chip.** The machine wire's per-track types (`machine-frame.c`) give a voice track its lead's type for as long as it is linked, so an added machine's player plays every note its lead sends there, and the track's own machine never takes over its voices mid-note. A voice track's own note records go to track 16 (none) at the same entry.

**Which sound a voice loads.** The frame's note handling (from `0x4002e4fa`) loads a track's sound in full (`0x4002d438`: its 71 targets and its sound-chip row) only when the sound the note names (`+0x40`, `+0x3c`, or the kit's track sound, `[0x80004704] + 0x34 + 0x450 * track`, when both are 0) differs from the one it last loaded, kept per track at `0x8000470c`; otherwise it copies only the edited values. A sequencer note names its sound; a note from the keys or MIDI names none, which means the track's own. So a key note moved to a voice track whose pointer stock had cleared (it clears all sixteen when the kit's track sounds move, and one after a sound lock) loaded the voice's own, unedited sound, played with the lead's machine. `core_voice_event` therefore names the lead's sound in such a note-on, and the voice loads the lead's sound whenever it last loaded another.

**Leaving a group.** A track `regroup` takes out of a group is its lead's former voice until it plays a note of its own. `core_voice_lead` keeps the lead's machine there, so a note ringing or fading on it is not handed to its own machine's player midway (with Morpha leading, SAMPLE took over a fading voice and played the lead's sample slot, the kick used as Morpha's wavetable, as a plain kick). A note-off that names the lead for a note a former voice still holds (`0x47db4310`, `0x47db4560`) goes to that voice: it would otherwise end the lead's note of the same source and pitch, or nothing, leaving the voice's note held. The former voice's own note-on clears its pointer at `0x8000470c` (stock's way to force a full load), so that note loads its own sound, and from then on it is its own track again.

**The row.** SETTINGS builds its rows once, so the label is rewritten each time the menu asks for it (`core_voice_row_label` in `voices-entry.s`, then core's `core_value_label`). The row is core's value row (`core_addrow`, `rows.c`) with its own draw: the icon at x + 0..8, two rows above the label's text like the stock icons (`fw_fillrect` counts the row's lines upward), and the count right-aligned at x + 19.

## Checked

Emulator only (coupled ColdFire and sound-chip run from a ready point saved with each image, the stock sound-chip image, the test card's one-second tone on track 1, two taps of trig key 1 about half a second apart), 23 November 2026. Not yet tested on a unit.

| Build | Result |
| --- | --- |
| Base `a3ced45e` (before this change) | The known stock PCM (`da40d90b…`). The second note cuts the first: peak 0.063, a single tone. |
| This base, every track at 1 | The first note is identical to `a3ced45e`'s, sample for sample (40,000 samples aligned on the first sound). The run as a whole hashes differently because the scripted key taps land at a slightly different moment against the audio (the first note 58 ms later); the second note again cuts the first (peak 0.063). |
| This base, track 1 at 3 (`MODWERK_VOICES_TEST=3`, a test-only build flag that sets track 1 at the first project load) | The second note rings over the first instead of cutting it: peak 0.0955 and a 10 ms RMS of 0.064 where the notes overlap (two tones), against 0.063 and 0.025 without linking. |

| The test project's own pattern played (PLAY, about 1.2 s), every track at 1 and with track 1 at 3 | The two runs' PCM is identical (`5af68b89…`): with track 1 leading, the sequencer's notes on the project's other tracks play exactly as without. |

| Track 1 at 3 playing Granula (an added machine, in progress), two notes, then SIZE (knob C) turned on track 1 while both ring | The second note plays on track 2 as a grain cloud (the voice track takes its lead's machine). A trace of each grain's length: before the turn 256 samples on all four voices (tracks 1 and 2); after it 48,000 on all four, track 2's in the same block as track 1's. The turn on the lead reached its voice. |

On a unit (reported by the author, 23 November 2026), Digitakt II OS 1.17 with this base and the Morpha module (an added machine) on the lead, loaded over USB:

| Build | Reported |
| --- | --- |
| `063eea9a` (voices rotating, a voice track's own machine between borrowed notes) | Chords from the keys: each note and each key release moved to another track, each sounding a different wave; letting go of the second key of a two-key chord left a note sounding that jumped to the first key's pitch. Save, load another project and come back: the track kept its settings. |
| `e6ffc45b` (voice tracks reserved for the lead, filled from the lead, copied at linking; held pitch from the keys dropped) | Chords play; after a while of playing and turning knobs, later chord notes no longer had the lead's settings. |
| `27dfadf8` (turns copied with key and MIDI notes, idle voices copied in full) | Chords with VOICES 3-4 and knobs turned while playing: every chord note keeps the lead's settings. |

Release checks of base `948be0c4` on image `27dfadf8` (that base with Morpha), reported by Claptom-music, 25 November 2026:

| Case | Reported |
| --- | --- |
| Sequencer trigs on a linked lead (Morpha on track 1, VOICES 3) | Pass. |
| A stock SAMPLE lead (one-shot, track 5, VOICES 3) | Sound pass. The row read `T9 VOICES` whatever track was on: SETTINGS builds its rows once, so the label kept the track that was on then. Fixed in this base (the label is rewritten each time the menu asks for it). |
| A muted voice track | Pass. A muted lead still sounds when played from the keys; not yet compared with stock (a muted track at 1 played from the keys), so open. |
| MIDI chords | Partial: the unit receives them but the audio sounds odd, possibly because of track 1's own trigs. Open; the tester will send a recording. |
| Changing VOICES while playing | No crash. Lowering VOICES to 1 while playing (a kick sample), the lead's first note played without its own sound (AMP and the rest), as a plain kick; then fine. |
| Two different machine modules at once | Not run. |

A first fix, base `f702c908` (image `e0244b16`: label, icon, note-offs to the voice that holds the note, a leaving voice's pointer cleared at once and its lead's machine kept only while it held a note), reported by Claptom-music, 25 November 2026: the label follows the track and the icon is right (asked: two dots as eyes over the note head); a held chord when VOICES drops ends properly; a former voice plays its own sound; earlier checks still pass. Failed: with Morpha on track 1, lowering to 1 still played the kick on the first hit, and the sub sometimes went missing. New: at random, the synth played with none of its edits. The emulator showed the cause of the last: after VOICES 3, 1 and 3 again, a chord note on track 2 loaded track 2's own sound (the pointer the first fix cleared). Both are addressed above (Which sound a voice loads, Leaving a group).

Emulator checks of base `2ead25d6` (image `b6ee842b`, the same Morpha package), 25 November 2026:

| Check | `27dfadf8` / `e0244b16` | `2ead25d6` |
| --- | --- | --- |
| SETTINGS on tracks 1, 5, 16 and 5 again, then 1, 9 and 6 (ColdFire panel probe) | `T1 VOICES` every time (`27dfadf8`) | as `e0244b16`: `T1`, `T5`, `T16`, `T5` (its count 3 kept), `T1`, `T9`, `T6`; the icon at x 42-50, rows 53-61, the stock icons' box, the count's digit from x 58 |
| VOICES 3 on track 1, a three-key chord held, VOICES to 1 while held, the keys let go (panel probe, held-note words `0x47db4310`) | tracks 2 and 3 still hold their notes after the release (`27dfadf8`) | every note ends |
| VOICES 3, a chord, VOICES 1, VOICES 3, a chord (the default kit's sounds differ in one value per track) | track 2 loaded its own sound (`e0244b16`) | tracks 2 and 3 hold the lead's values and its sound's pointer |
| Then track 2 played from the keys on its own | | it loads its own sound (its value and pointer) |
| VOICES 3 with Morpha on track 1, the chord held, VOICES 1, the keys let go (coupled, 50 ms RMS) | the former voice's note stops at once around the release, no tail (`27dfadf8`) | both notes ring until the release (RMS 0.063), then fade together with the lead's release (0.047, 0.034, 0.025 in 0.25 s windows, against one note's 0.031, 0.023, 0.017) |
| Every track at 1, the same script (coupled) | `27dfadf8` | the first note identical sample for sample; the level identical in every 50 ms window of the run (the second key lands a few milliseconds apart in the two runs, so the mix after it is not compared sample for sample) |

The emulator's sequencer stops after a pattern's first step, so the kick pattern of the report was not replayed.

On a unit: Claptom-music tested image `b6ee842b` (base `2ead25d6` with Morpha) on a Digitakt II, OS 1.17, over USB, 25 November 2026, with the steps above (icon, the kick when lowering VOICES while playing, edits kept after VOICES 3, 1, 3, a held chord when VOICES drops, a former voice played on its own), and reported it ready for review; no case was reported failing.

The owner's review cases, on a unit (reported by Claptom-music, 1 December 2026), image `d3372d20` (SHA-256 `d3372d2028941687702804defef5f220253d656c90c6eb4200dd7ce7c73ebdcb`: this code with chord recording and the own-sound restore, base `42465f2a154da6cb364027b464ed57af9a50fcf38df1891644fac0c957eeb8b4`, Morpha on track 1, VOICES 3):

| Case | Result |
| --- | --- |
| A kit reload while linked, then a chord from the keys | pass: every note with the lead's edited sound |
| A sound lock on a lead's trig, the pattern played, then a chord from the keys | pass: the chord sounds like the lead's own sound |
| MIDI chords | pass |
| A project with track 1 linked, then Load Project of one with every track at 1: tracks 2 and 3 played | pass: their first notes are their own sounds |

The builds named above, in full (SHA-256 of the base package and of the composed image; every image has the Morpha module on the lead):

| Image | Image SHA-256 | Base SHA-256 |
| --- | --- | --- |
| `27dfadf8` | `27dfadf8e154c4be673b9377b8b0c4d7c6a32b53cf9b83c8edddc5f4cd463254` | `948be0c4b9c332d945f0efd2b81df44777e59e03b70cac10cea3e7ce0e1f39b7` |
| `e0244b16` | `e0244b161d44b3a5250ca9d770f44253f8de8f710162a948e12db589561841a0` | `f702c908e1cc32ecfd7bb670e9ecffa6d05a33b62983bf5cc442b07b61375021` |
| `b6ee842b` | `b6ee842b178c13595dff760ee321760920826acb6d791e10b02001351bc39ea5` | `2ead25d6470593267c9002e9dfbaa14c21910ec364b47b2b0c82b48cfe848abc` |
| `094b8a09` (with chord recording) | `094b8a0983bac35535cdd5275f16357d65f065132141500ab4c5ba6b2fb55e4d` | `a84c844c072ff700fa7e65d1f6a08e329bb605e78d9c11f282fea6bdab53fc4c` |
| `2b4850e1` (with chord recording and the own-sound restore) | `2b4850e1b0df37a9a7201e432ed9d364b968bc4fc430c495d913d6685fd89c04` | `1c2c201650f7f5f457af2e3bc99d3a74e89a2899ca2ea7ffd88b72648ac86cac` |

## Open

- A knob turned in the same frame as a sequencer note-on on the lead reaches a ringing voice only when it moves again (a voice with no note gets it from the idle copy).
- A knob turned on the lead overrides a voice's trig lock on that parameter while the voice's note plays.
- The setting is per project, not per kit or pattern.
- Chords from the trig keys in chromatic mode are not checked: in the emulator a second key held with the first added no note on either build.
- Changing VOICES while notes play regroups at once (routing pauses while the groups change). A note-off for a note no track of the group or waiting track holds stays on the lead.
- A muted lead played from the keys sounds on a unit (`27dfadf8`); whether stock does the same for a muted track is not yet checked.
- Two machine modules at once are not run on a unit.
