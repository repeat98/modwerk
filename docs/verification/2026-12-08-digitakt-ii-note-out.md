# Proposal: audio tracks that also send MIDI notes (Digitakt II base)

Status: proposed for the Digitakt II cumulative base draft (#2566), for owner review. No base code, no stock site found yet. The design was chosen with the developer on 8 December 2026. The module is claimed on the agent board as `digitakt-ii/note-out`.

## Why

A musician sequences outboard gear, here a modular kick through a MIDI-to-CV converter on the DIN output, from the same pattern that plays a sample. Stock needs a second, MIDI track carrying the same trigs, kept in step by hand. The musician wants one trig to do both: the audio track plays its sample as it already does and also sends the note on MIDI. With the track's stock output routing set to nothing, the same sample is a silent trigger source that the stock sidechain tools and Sidechain Comp can duck other tracks from.

## What the musician gets

- **A per-track switch.** Any of the sixteen audio tracks can be set to NOTE OUT. A track that is switched on sends each of its note trigs as a MIDI note on DIN, on the MIDI channel of the track's own number (track 1 on channel 1). Choosing another channel per track is a nice to have, sixteen small values saved with the project, and not part of the first release. Switched off, nothing changes: a fresh install is a bit-exact passthrough.
- **The same note.** The pitch and velocity are those of the audio event, after parameter locks, chords, scale and any other module's pitch change (`ev_seq_note`); velocity is never sent as 0, which is a note-off on the wire. The note-off comes from the audio event's length. A sample's event may carry no usable length (a one-shot plays to its end), so the base states what the event holds and the module uses a documented default gate when it holds none. A trig that arrives while the same note still sounds sends the note-off first. A stop, a pattern change, a mute or removing the module ends every sounding note.
- **Stock timing.** The note leaves on the sequencer's own step, tempo, track speed and swing ([sequencing.md](../module-guides/sequencing.md)): no clock of its own.
- **Where to look.** One row in SETTINGS, NOTE OUT, that opens a sixteen-track mask on the TRIG keys, lit as on the FX page. It is saved with the project in a `core_project_archive` block (index 7, two bytes), because a package cannot reach `core_projdata`. The row goes through `ev_settings` (index 4) and lands in SETTINGS > MODWERK > SETTINGS. The developer to confirm: this row, or a per-track gesture.
- **Silent kick.** Stock output routing already sends a track to nothing and needs no module.

## Interfaces proposed

### Velocity and length in the `ev_seq_note` context (event 5, ColdFire, sequencer context)

Owner's answer on #2841: extend what exists. Add velocity, length in stock ticks, step and deadline **at the end** of `struct dt2_seq_note_context` (`modwerk/seq-note.h`), because packages already read the fields it has. The module is a read-only subscriber at the site `ev_seq_note` already owns, after the pitch chain has settled and before the note enters the stock queue. The base fills in the context, so a module never reads stock structures. A separate `ev_seq_note_out` event is added only if the stock site turns out unable to supply velocity and length, and the reason is written here first.

### `core_midi_out` (raise, ColdFire)

`int core_midi_out(uint8_t status, uint8_t d1, uint8_t d2)`: queues one channel message for DIN. It is bounded: a fixed ring of 64 messages, returns 0 when full and counts the drop in `core_midi_out_dropped`. It never waits, never sleeps on a mutex and never calls a stock routine that can block (the [USB record](2026-11-26-digitakt-ii-bounded-transmit.md) found stock's serializer waits without a deadline). The base drains the ring from the MIDI task or a tick the stock OS already runs, so stock's own MIDI messages keep their order and real-time bytes pass through between ours. USB MIDI is not part of the first release, and the ring is designed for it: one queue with a port per message, beside the base's own `send()` in `base/link.c` (which sends through stock's `sysex_send` only while stock's in-flight count leaves room, and otherwise drops and counts), not the adapter in #2524. For a package to call it, `core_midi_out` is a raise like `mw_additem` (index 9), at the next free index, 11. It is named here and claimed on the board once the design settles.

Note-offs belong to the module: it keeps up to sixteen sounding notes (one per track) and sends every outstanding note-off on stop, pattern change, mute and removal.

## Stock site

Not found. The OS 1.17 sites for (a) the note construction after `ev_seq_note`, with velocity and length, and (b) a DIN transmit that is safe to call from the sequencer context have to be found from the owner's own `Digitakt_II_OS1.17.syx`, locally, and recorded here as addresses, lengths and SHA-256 guards only, no stock bytes. Until then this is a design, not a hook.

## What the base's note path already reads

From the base's note bridge (`seq-note-bridge.c`, a reading of the repository's own code, not run on a unit):

- **Pitch** is byte `0x26` of the stock note record, which `ev_seq_note` already reads and rewrites.
- **The track** is passed to the bridge, so the track-to-channel mapping needs nothing new.
- **A start time** is at byte 8 of the record on the first step of a PLAY, and the grid code reads deadlines on later steps. The ring can hold a note until its time with it.
- **Velocity** is probably byte `0x27`, which the bridge requires to be nonzero. Unconfirmed: nothing in the code names it.
- **Length** is not read anywhere in the base. Its source, if the event has one, is unknown. This is the least certain part of the design, and open question 5 decides it.
- **Only a verified record shape reaches the hook.** Any other record falls back to stock, so each case the musician expects (chords, probability, fills, conditions, a PLAY on the first step, a pattern change) is checked against that shape on the unit before it is claimed.
- **No MIDI output exists in the base.** The ring and its drain are new.

## Who patches this site today

Nobody. `ev_seq_note` is pitch only; the Chord Arp module uses `ev_seq_audio_phrase`. No library module sends MIDI. The board holds `digitakt-ii/tables/6-7` (core_fx and core_filters) and the native USB receive and transmit work (#2524, #2525) in the same area. This proposal takes neither, and the DIN path must not collide with the USB transmit work. The base owner decides whether one bounded MIDI ring serves both.

## Use case that sets the priorities

The developer's kick is a modular voice triggered over DIN through a MIDI-to-CV converter. The internal sample on the same track is routed to nothing with stock routing, and is used only as a silent sidechain source for the internal sounds (to be confirmed on the unit that a track routed to nothing still drives the stock sidechain). The duck follows the sample at the stock step time, and the modular kick follows the MIDI plus the converter's and the modular's own delay. So a constant offset is tolerable and a small lead of the duck is probably inaudible. Jitter from step to step is not: it moves the kick against the duck. The ring's drain should therefore favour steady timing over lowest latency, and acceptance measures the spread.

## Open questions for the owner

1. Is a DIN-only bounded ring acceptable first, with USB MIDI joining it when the USB link lands?
2. Can the base pass velocity and length in the existing `ev_seq_note` context, or does it need its own site?
3. The default channel is the track's number. Does stock's own channel assignment for an audio track (the AUTO channel and the track channels) differ, and which should the module follow? A per-track channel choice is deferred.
4. Does the stock sequencer use the same DIN output for clock? Clock stays stock's and passes through. Does the DIN port's THRU setting stop a module sending, and should the module say so?
5. What does the audio event hold for a sample's length, and can the base pass it?

## Acceptance before release

1. Builder tests with the owner's OS: with no subscriber, the image is byte-identical in behaviour to today's base.
2. Emulator, coupled ColdFire and sound chip: a track switched on sends note-on and note-off at the stock step times (compare to the audio note onsets as `ev_seq_note` does), with swing and track speed at 2X. A ring that fills drops and counts, and a flood leaves stock's own MIDI untouched.
3. Unit, OS 1.17, exact image named by SHA-256, a MIDI monitor on DIN: notes arrive on the track's channel with the trig's pitch and velocity; a stop and a pattern change leave no stuck note; track routed to nothing is silent; the settings come back after Save Project, reload and a power cycle. Not tested until run.

## Stated limits

- OS 1.17 only. The developer's unit is now on 1.17. Nothing here has run on it yet.
- A micro-timed trig falls back to stock in the base's note path, so it may send no note. The developer's silent kick should be nudged with the sample's start offset, not micro-timing, until this is settled.
- Microtimed trigs, and playback through source rests, fall back to stock in the base's note path today ([README](../../sdk/machines/digitakt-ii/elekloader/modwerk/README.md)). The proposal inherits that until the owner decides otherwise.

## Update, 10 December 2026

Folds in the owner's replies on #2841 (9 and 10 December): velocity and length extend `ev_seq_note`'s context; the two bytes use `core_project_archive`; the settings row uses `ev_settings`; `core_midi_out` is a raise at index 11; the ring sits beside `send()` and is shared with USB later. Open questions 3 to 5 are facts to find from OS 1.17 on the developer's own computer and to record here as addresses, lengths and SHA-256 only: stock's channel for an audio track, clock and DIN THRU, the length a sample's event holds, and the DIN transmit site. Not done yet.
