# Digitakt II OS 1.17: how a MIDI track's note is queued, sent and ended

Read for the base hooks `ev_seq_midi_phrase` and `ev_midi_key_note`. This is a reading of the author's own `Digitakt_II_OS1.17.syx` (SHA-256 `26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5`) with GNU binutils 2.47. **Nothing here ran on a unit or in an emulator.** Addresses, lengths and hashes only.

| Site | Address | Bytes | SHA-256 |
| --- | --- | --- | --- |
| Sequencer's MIDI note constructor | `0x400d6e88` | 956 | `94561bb3362527c82291147c9d0f57c068d916f5fd597ed2e18dbf4df971091e` |
| Shared submit call | `0x400d82f8` | 6 | `74cb3c143b6a825d695e48fbac2bca8e5ce59700baca9721a368828f7bbba81e` |
| Frame's branch for kind 3 | `0x4002e0f4` | 68 | `2fe6dcdcfd90b4515d5f9d1673014377952f476106f3a96cb061f78069f31874` |
| MIDI task's note-on path | `0x4012cd18` | 530 | `4bdbf89e695b2763479ce8a71f14c511cec9ee831a990be4f8711f68f6d229a5` |
| MIDI task's timed note-off loop | `0x4012d13c` | 154 | `2ab54b8500b693b2a562dc6409fa0420a322b87b8d96a9733a5700621e054a0a` |
| MIDI payload allocator | `0x4012bff0` | 38 | `d61f1f9af30b1388ca1e177437649201909d3b837232232a8fc7cfdc87a2c79f` |
| Played note, on | `0x4005c5e8` | 200 | `afd084e9f5e0916ace602f9c94094c0b11864936ff656c2b68e15eca96301bba` |
| Played note, off | `0x4005c6b0` | 122 | `1f1092e6653c3fc6ec5ded0abc275fe16986d07d77a97ffd9de7727e50ecd8ec` |

## What the code does

- **One queue.** A MIDI track's step builds a kind 3 event and submits it at the call audio notes use, which the base owns for `ev_seq_audio_phrase`. `core_seq_phrase_replace` passes any kind above 1 to stock, so MIDI notes are untouched today.
- **The note is in a payload** the event names at `+0x18`: track `+0x08`, 1 for a note-on at `+0x0c`, the lock row index `+0x18` (-1 for the payload's own row), pitch `+0x26`, velocity `+0x27`, length code `+0x28`, 1 for a sequencer note at `+0x34`. The frame writes the start time to `+0x30` and hands the payload to the MIDI task.
- **Stock ends the note.** The MIDI task turns the length code into a duration, adds it to the start time and keeps the note in a list ordered by end time. It sends the note-off itself. The same note played again on its channel gets its note-off first, and another task message flushes the whole list. Length code 127 has no end time.
- **Mutes are checked in the MIDI task,** after the queue.

## What it means for a MIDI phrase hook

- A phrase needs note-ons with a length code only, no release events. Gate times are limited to the lengths stock's codes offer.
- **The payload pool holds 64, and its allocator does not check for an empty list.** The base has to count free payloads as well as events before it commits a phrase, and leave room for stock.
- Played notes appear to pass through one on and one off routine. The base would have to offer them as a hook, and let a module keep a held note from sounding by itself.

## Notes still sounding (read 23 December 2026)

| Site | Address | Bytes | SHA-256 |
| --- | --- | --- | --- |
| Transport stop, position kept (state 2) | `0x400d7466` | 80 | `efe6419a05a13122377ed512ffc3768b453582fd1e7335aff6c0be7a94a4eb8f` |
| Transport stop, state 0 | `0x400d6722` | 110 | `2ae94b35e42c158328c91a2bf1b529f7863fa20da40bec2d8ec3e78b251cb481` |
| Transport stop, state 0 | `0x400d799a` | 140 | `d751b7f617b12d56b9925f8ddff6aa5908052be4a97d30366c78c285fb3346fc` |
| Event queue clear | `0x4013aad0` | 100 | `e79f9fe687383bf3d19578abeb5878e5bf14dfdf855010bfc920557b456f3032` |
| Its callback, which frees a kind 3 payload | `0x4002d41c` | 28 | `c02f6948db747192be8b6212eebb1c461e7287dae2bd9d43995806c040f92104` |
| Post of the flush message (type 4) | `0x4012c01e` | 64 | `790e1615cabfd52d6118d084e424d294cb00c3e590457f2ef59b446863d380f5` |
| MIDI task's flush | `0x4012d1de` | 300 | `68c56bc7995aeaaf606b6cf4893bbcf4c5c1bbe55b91078e476e6ec55422016b` |
| MIDI task's mute gate | `0x4012c81c` | 138 | `3dc048bedb6bd7b3b61ef05b641735f3f69c57e5eef8f4e0b017a40cc5a7326d` |

- **Stop.** Three transport routines clear the event queue, which returns each queued MIDI payload to the pool, then post the flush. The MIDI task sends a note-off for every note in its timed and endless lists. Until it has, it drops sequencer notes still on their way.
- **Mute.** The gate drops a muted track's sequencer note-ons. A note already sounding ends at its own length.
- **Pattern change.** The three stops are the only direct calls to the flush, so none was found on a pattern change: a sounding note ends at its own length.
- **Transport state** `0x43164f94`: 1 playing, 2 after a stop that keeps the position, 0 stopped. Stock schedules steps at 1 only.

## Open

The length table's values against real time, and all of the above on a unit.

## KEYBOARD mode (read only, not run)

- `0x4004af88(view)` answers whether KEYBOARD is on, as a byte in d0; `0x4004afbc(view, on)` sets it. The view is the one `fw_track_at` takes (`*0x44f370a0 + 0x30`).
- The KEYBOARD key (id 18) reaches `0x400650a0`, which reads that answer at `0x40065e1c`.
- `KeyboardView` (vtable `0x401f68e0`) is put on the view stack once, at `0x400646fc`, and stays there. Its presence does not mean KEYBOARD is on.
- The bytes at `+624` and `+626` of the object at `*0x44f370c0` are other modes, not this one.
