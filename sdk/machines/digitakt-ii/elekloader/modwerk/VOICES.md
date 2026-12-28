# Linked voices (Digitakt II OS 1.17)

A lead track plays its notes on the tracks after it, so notes overlap instead of cutting each other off, and live or MIDI chords sound on several tracks at once. The base owns it: every machine, stock or added by a module, plays this way, and no module carries voice allocation of its own. Code: `voices.c`, `voices-entry.s`; the frame entry in `mixer-entry.s` calls `core_voice_frame`.

## What the musician does

SETTINGS shows a row named after the track you are on, `T1 VOICES` to `T16 VOICES`, from 1 (stock) to 8: its icon in the stock rows' icon place, the count, then the label. LEFT and RIGHT change it. With 3 on track 1, tracks 1, 2 and 3 form a group: each new note track 1 plays from the keys or MIDI goes to the first of them, from the lead on, that holds no note from the keys or MIDI, so the lead takes a chord's first note (the trig keys send a chord from the lowest note up) whatever the pattern plays there; with all three busy, to the next one in turn. The pattern's notes of the lead play on the lead, or, while it holds a note, on a voice track with no steps of its own.

- The voice tracks belong to the lead while linked: their sound in the kit becomes a copy of the lead's (machine, filter, amp, effects, everything) and their track's TRIG page defaults, length, swing and speed the lead's, kept up to date while linked; they follow knob turns made on the lead. Their own steps play and their own key presses are silent. Back at 1 they get their own sound, machine and settings back.
- **Set VOICES back to 1 before saving, changing kit or loading a project.** The voices' own sounds are kept in memory only while linked: SAVE PROJECT while linked saves them as copies of the lead (after a power cycle their own sounds are gone); a kit reload while linked gives nothing back; a pattern played while linked keeps the lead's length, swing and speed on the voice tracks, and VOICES 1 restores only the pattern that was playing when the group formed. The kit write stays in this release because a voice track's own steps take their trig defaults (velocity, length and two more) from their own pattern track and their timing from its length, swing and speed, which a note alone cannot carry; the version without kit writes (each note naming the lead's sound and defaults) is left for a later change.
- Live recording on the lead puts each note on the track that plays it: a chord records as one step on each of its tracks.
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

**Live recording.** The sequencer records a live note with `0x40048fb2` (arguments on the stack: sequencer, track, note, velocity, a flag, step, …; it looks up the track's object with `0x4003f304` and writes the step through `0x40059988` and `0x400597c8`). Found with a write watch on pattern 0 while a tap was recorded: the step word at `pattern + 0x6a5 * track + 2 * step` (here `0x11`, then `0x391`), then the step's bytes 0x100, 0x180, … 0x400 further; the frame chain from `0x400597c8` led back through `0x400599ba` and `0x40048fb2` to the event handler at `0x40031a60`. The routine runs about 40,000 instructions before the frame plays the note (the held-note tables were written after the step). The base's jsr replaces its first 6 bytes (`linkw %fp,#-68; moveq #15,%d0`, SHA-256 `ed508655…`); `core_voice_record` changes the track argument of a lead's note to the group track it will play on (as `pick` chooses, skipping tracks other recorded notes have taken) and leaves a pending entry that `core_voice_event` uses to send the note there. When the frame plays a note from the keys or MIDI before the routine has seen it (no pending entry), it marks the track it chose as holding a fresh note of that pitch, and the routine records the note there. Any other note the group already holds (the keys sending a held note again) is not recorded (track 16: the routine returns at once). Each chord note therefore lands as an ordinary step on its own track, editable like any step.

A linked voice track's own steps play while it is linked: a sequencer note-on on a voice track keeps its track. To make them sound like the lead, the base copies the lead's sound in the kit (`0x426532ec + 0x450 * track`, 0x450 bytes) and its pattern track's settings (`+0x480` to `+0x48f`: the TRIG page defaults the note record's constructor at `0x400d6d24` falls back on when a step sets none, then length, swing and speed) to each voice track, in full when linking, then one voice a frame and a sixth of the sound at a time (only the words that differ are written), so the frame interrupt stays short. Pointing the step's note record at the lead's sound (`+0x3c`) was tried first and is not enough: on a unit the recorded chord notes played louder, unfiltered and without envelope; in the emulator a voice track's own note played 9 dB over the lead's and held flat, still 9 dB over with the sound copied but not the track's settings, and at the lead's level with its decay with both (rms 0.045 against 0.043). Its own key presses still go to no track.

On the unit (`11fa7318`, the record hook with the pointed sound, the pattern running): of four linked tracks only tracks 1 and 3 recorded, and the sound went wrong while recording. In the emulator the sequencer plays only its first step, so neither could be reproduced; the fill order above (live notes ignore what the pattern plays on a track) and the pattern notes' rule (never on a voice track with steps of its own) answer the likely cause, pattern notes taking track 2.

On the unit (`f83435c3`, those two rules and the copied sound and settings, the pattern running, reported by the author): recorded notes sounded like the lead, but some of the linked tracks again recorded nothing, and changing pages on a linked track lagged (up to about a second) while the pattern ran, not on the lead. The likely cause of the missing notes: the recording routine skipped a note the frame had already played, taking it for the keys sending a held note again; the fresh marks above record it instead. The lag's cause is not confirmed: the idle copy now compares a sixth of a sound a frame instead of all of it, and writes a track's targets only where they differ. Neither could be reproduced in the emulator, whose sequencer stops after its first step, but one emulator run recorded a chord's second note after the frame had played it (held-note tables written before the step), on the track playing it. With both changes (`800a4a6f`, table below) the author reported every linked track recording its note and no lag.

Emulator (track 1 leading 3, rotating test build): REC + PLAY, three taps of trig key 1: the first recorded on track 1 and played there, the second on track 2, the third on track 3 (step words `0x391`, held-note source 2 on the same track). Playback of recorded steps could not be checked: after STOP and PLAY the emulator's sequencer played only its first step. Every track at 1: the project's pattern and the default note as before.

**Sound chip.** The machine wire's per-track types (`machine-frame.c`) give a voice track its lead's type for as long as it is linked, so an added machine's player plays every note its lead sends there, and the track's own machine never takes over its voices mid-note. A voice track's own key presses go to track 16 (none) at the same entry; its own steps keep their track.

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
| `800a4a6f` (chord recording: voice tracks copy the lead's sound and settings a part at a time, fresh marks) | Chords from the keys recorded with the pattern running and VOICES 3-4: every linked track got its note, and the recorded notes sound like the lead. Page changes on a linked track while the pattern runs: no lag. A recorded note on a voice track edits like any step. Recorded timing fine with quantize on. Live chords, knobs and Morpha's FOLD as before. |
| `b8cff950` (with the fixes of #2204 and a voice's own sound and pattern settings kept while linked and put back when it leaves) | VOICES 3 with Morpha leading, chords, then VOICES 1: tracks 2 and 3 return to their own machines and sounds (before: they stayed Morpha copies). Chord recording, the shared level and POS passed again; also on `2b4850e1`. Emulator (panel probe): the machine type bytes of tracks 2 and 3 went 0, 9 (linked), 0 (back at 1); the build without it left 9. |

The kept sound is in memory only: a project saved while tracks are linked keeps the copies, and another kit or project loaded while linked puts nothing back.

**PERFORM KIT** plays a copy of the pattern's kit and goes back to that kit when it is switched off. VOICES changed meanwhile keeps the voice's own sound from the pattern's kit, not the performance's, and puts it back into both (#3135). Edits made to a track during the performance, before it was linked, are therefore not put back. Checked with `sdk/tests/test_dt2_voices_kit.py` on a computer; not yet on a unit.

The restore's cases from the owner's review, on a unit (reported by Claptom-music, 1 December 2026), image `d3372d20` (base `42465f2a`):

| Case | Result |
| --- | --- |
| SAVE PROJECT while linked, a power cycle, VOICES back to 1 | as documented: tracks 2 and 3 stay copies of the lead |
| A pattern change while linked (track 2's TRIG velocity 40 on patterns A and B, track 1's 100), VOICES back to 1 on pattern B | fail: track 2 read 100 on both patterns. Cause: lowering VOICES 3 to 1 passes 2, whose regroup kept the lead's copy over track 2's own settings, and the settings went back only into the pattern on screen. Fixed (`7ab9a25f2`): what was kept is never kept over, and the settings go back into the pattern they came from. Emulator (`cf_script`, track 2's first TRIG default poked to 40 on A01, VOICES 3 on A01, VOICES 1 on A02): A01 reads 40 again, A02 keeps the lead's (the documented loss); before the fix, 100 on both. On a unit with the fix (image SHA-256 `865cbe341dd002c6d88f3a1daae3c93c27024e801743daa8cbef1784b1c84c6c`, base SHA-256 `616b05ddb30079e705ea0aa2e9edd9e3fca31cdb6960976978d51f8318ef0ceb`): pattern A's track 2 reads 40 again, pattern B's 100: pass. |
| A kit reload while linked, then VOICES back to 1 | pass: tracks 2 and 3 get their own sounds back (the same kit) |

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
