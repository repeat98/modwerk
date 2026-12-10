# Proposal: audio tracks that also send MIDI notes (Digitakt II base)

Status: proposed for the Digitakt II cumulative base draft (#2566), for owner review. No base code, no stock site found yet. The design was chosen with the developer on 8 December 2026. The module is claimed on the agent board as `digitakt-ii/note-out`.

## Why

A musician sequences outboard gear, here a modular kick through a MIDI-to-CV converter on the DIN output, from the same pattern that plays a sample. Stock needs a second, MIDI track carrying the same trigs, kept in step by hand. The musician wants one trig to do both: the audio track plays its sample as it already does and also sends the note on MIDI. With the track's stock output routing set to nothing, the same sample is a silent trigger source that the stock sidechain tools and Sidechain Comp can duck other tracks from.

## What the musician gets

- **A per-track switch.** Any of the sixteen audio tracks can be set to NOTE OUT. A track that is switched on sends each of its note trigs as a MIDI note on DIN, on the MIDI channel stock assigns that track in its MIDI configuration, found through stock's own channel map (see the stock sites below), so the musician's channel setting is followed. Choosing another channel per track is a nice to have, sixteen small values saved with the project, and not part of the first release. Switched off, nothing changes: a fresh install is a bit-exact passthrough.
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
3. Answered from OS 1.17 (see "The audio note record and the channel"): stock keeps a channel per track and maps a track to it through one routine, which the module calls. Still to confirm on the unit: that a track set to AUTO behaves the same. A per-track channel choice inside the module is deferred.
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

## Stock sites found on OS 1.17 (10 December 2026)

Read locally from the owner's exact `Digitakt_II_OS1.17.syx` (SHA-256 `26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5`), MAIN at `0x40000400`, 3,275,616 bytes, SHA-256 `a1e7b657b705eba1a19d81c33c1e11ba9c409816447ad74005d7bbf36da6d964`. Capstone 5.0.6 (M68K mode) plus Modwerk's ColdFire classifier; two ColdFire-only words inside the ring writer did not decode and were read as zero-extends from context. This is a reading of the binary, not a run on a unit, and no stock bytes are recorded here, only addresses, lengths and hashes. The ranges are whole routines; a matching hash fixes identity, not timing.

| Site | Address | Length | SHA-256 |
| --- | --- | --- | --- |
| DIN ring writer | `0x40002612` | 308 | `1370d209c439747e91df1d16d19fd9edada7a623db87fc4f21855a8d823de627` |
| MIDI port route | `0x40121adc` | 118 | `afed7fc69b29efc6b67394b9fa641449e898dc1584b0ad66e0e56de9d76a35ff` |
| Note-on sender | `0x40121b68` | 108 | `c63fd9c2c6208d2c9d0401e090a0a8358c18c74e241493b1dd3d20af41bbf970` |
| Note-off sender | `0x40121bd4` | 88 | `8068f2fa1ac34dcbd0e4e3d7bdc1e1d5c8f533a9410c7595281f597b7ce20985` |

What they do:

- **Note-on and note-off senders** take (channel 0 to 15, note 0 to 127, velocity). Note-on refuses a velocity of 0 or above 127, so a velocity of 0 is never sent as a note-on. Both send three bytes through the route with the port argument 1 (stock's own choice of port). Both return at once, sending nothing, when the MIDI output flag at `0x44f370a0` is zero. Control change (`0x40121c2c`) and NRPN (`0x40121c74`) are siblings. The module can call the note senders directly once a ring drain calls them; it never builds a status byte of its own.
- **The route** takes (length, buffer, port). Port 1 is resolved from the project's output setting by `0x40121aa0`. Port 3 writes the DIN ring, port 4 writes the DIN ring and then USB, port 2 is USB only (mutex, then the serializer `0x40004734`, as the [November record](2026-11-26-digitakt-ii-bounded-transmit.md) found). So a note sent on the stock route follows the musician's own output setting.
- **The DIN ring writer** copies the message into a 4,096 byte ring (state near `0x40964d30` to `0x40964d50`), starts the transmit DMA, and does all of this with interrupts masked. A full ring is **not** refused: the routine goes back to its start and tries again with no deadline. A ring drain must therefore check the free space itself before it calls, and send only when the whole message fits. Free space is 4,096 minus the bytes the DMA has not yet taken; the registers it reads are in the routine.
- **Who else uses the ring writer.** Fifteen direct call sites, among them the route and several in the `0x4011f9..` to `0x4011fe..` range, which look like the realtime and SysEx paths. One call writes a whole message with interrupts masked, so a three byte note cannot be split by a stock realtime byte. This answers open question 4 in part: clock goes through the same ring, so stock's own MIDI and ours stay in order by being written one whole message at a time.

What this changes in the design:

- `core_midi_out` does not need its own transmitter. Its drain calls the stock note senders from a tick, when the ring has room, and counts a drop when it has not. That keeps the output setting, the enable flag and the validation stock's.
- The earlier idea of a 64 message ring remains, because the sequencer context must never wait.

Still open (not found yet): what the audio note record holds for length, and whether byte `0x27` is velocity; whether stock's channel for an audio track differs from its track number (the stock MIDI track note path at `0x4005c6b0` reads a channel and a route kind from the track record and is the place to compare); and what the DIN port's THRU setting does to the output setting. Nothing here has run on the unit.

## The audio note record and the channel (10 December 2026, second reading)

Same method and limits as the section above: a reading of the owner's OS 1.17 image with GNU binutils 2.47 (ColdFire V4e) and Capstone, no stock bytes recorded, nothing run on a unit.

| Site | Address | Length | SHA-256 |
| --- | --- | --- | --- |
| Record defaults, start path | `0x400d6d38` | 28 | `14ffa4826bf7032997741c3ab36dfd54e2b334312d48606be769b43300e62fd2` |
| Record defaults, step path | `0x400d71e6` | 28 | `2e7f14bd1348d3b82e329f35168a4ad213ddb826c2acc2164d723cef9ff06ce1` |
| Record field run (trig-parameter masks) | `0x4005a330` | 166 | `1a3f90945b078e1f33d31d8c4da19782d266665243a67f9bdc028f3da64f7a33` |
| Channel map | `0x40121984` | 70 | `2ce77b8396a03f1ad2e606e6654fb1be8d08875b5e99930e0e329a80eb617cbe` |
| Auto-channel table lookup | `0x4004c212` | 78 | `496626f11aaa0d42d92d508d0e2303d30773c90461ac9f8fde8767a3c1b49677` |

**Open question 5 and the velocity byte.** In the note constructor (`0x400d6982`) the record's bytes `0x26`, `0x27` and `0x28` are filled from three bytes of the track's own data (offsets `0x485`, `0x480`, `0x481`) when the trig has no parameter lock (a negative override index in record word `0x20`), and byte `0x29` is cleared. A second routine (`0x4005a330`) walks a run of record bytes `0x24` to `0x2d` and pairs each with a distinct lock bit (`0x80`, `0x800`, `0x100`, `0x1000`, `0x200`, `0x2000`, `0x400`), the same bits the constructor tests on the step's flags. The first three of the run follow the stock trig page order. So: byte `0x26` is the pitch (confirmed by the bridge), byte `0x27` is very probably the velocity and byte `0x28` very probably the length. **Neither is confirmed.** What a length value means in time, and what a one-shot sample stores there, is not yet read; that needs the voice start routine that consumes the record. The unit test decides it: send a trig with a known length and read the MIDI monitor.

Consequence for the design. With a parameter lock on note, velocity or length, the record's byte is **not** the value that plays: the constructor leaves it, and the locked value lives in the pattern's lock table, reached through the record's word `0x20` (a non-negative index). The base's existing bridge already refuses that shape and falls back to stock, so a locked note would send no MIDI. That is a limit the first release states (like micro-timing), or the base finds the lock table read and passes the locked value; the owner decides. A musician who locks velocity will hear the sample and get no note.

**Open question 3, the channel.** Stock converts a track number to a MIDI channel through `0x40121984`. When the settings' auto-channel flag (`0x4004ca26`, settings word `+0xe8`) is set it returns an entry of a 17-entry per-track table in the settings (`0x4004c212`, entries at settings `+0x5c`, index 16 falling back to `+0x58`); otherwise it tail-calls another mapper (`0x4004c3da`) that follows the track's own channel. So stock **does** keep a channel per track, set in the MIDI configuration, and the note senders expect it. The module should call the same channel map for its track rather than assume channel = track number, so a musician's channel setting is followed. The track number is used only as a fallback if the map is unavailable.

**Still open.** The length's units and the one-shot case (question 5). Whether the DIN port's THRU setting stops a send (question 4, second half): the ring writer does not read it, so a THRU setting that merges input into the output would act elsewhere, and stock's own track notes would show it. Both need the unit.
