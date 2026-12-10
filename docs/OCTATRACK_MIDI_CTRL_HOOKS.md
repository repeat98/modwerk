# MIDI track CTRL SETUP hooks and NRPN (design)

Status, 10 December 2026: the owner approved four logical CTRL SETUP/send hook families. This base registers seven
site-specific take hooks so each callback keeps its own displaced instructions and register context. The spans and
guards were checked against the local OS 1.40C input; the generated base includes these events, but this exact build
has not yet been tested on a unit.
The addresses were first identified by static readings of the image, including [MIDI_TRACKS.md](../sdk/octabam/docs/MIDI_TRACKS.md);
the unit traces confirm the specific encoder and press callbacks, not every address or route.

## Why

A MIDI track's CTRL1 and CTRL2 pages send CC 0-127 only. The first module, **MIDI NRPN** (draft #2538), adds NRPN
to those knobs: past CC 127 in a knob's SETUP list the value reads `NRPN`, and pressing the knob there opens a page for
the NRPN number (MSB, LSB) and the value size (7 or 14 bit). A knob set to NRPN sends and receives that parameter.

Stock offers no way to do this without patching its sites, and those sites are shared with other work: CC Map patches
the CC handler, and the Midi Mode 2 draft (`sdk/drafts/midi-cc-slots`) reuses CTRL1 SETUP's hidden bytes. Brain-style
modules that rename CTRL knobs reach the same page. So the sites belong in the base, and the NRPN module is the first
subscriber. It builds and works as the only module chosen.

## Base hooks

| Hook | Kind | Stock site | When | Why the base, not the module |
| --- | --- | --- | --- | --- |
| `ev_ctrl1_setup_knob` | take | 0x4003a7f4 (callback entry) | an encoder turn reaches the CTRL1 MIDI track SETUP callback, before the stock CC-number clamp | stock clamps the CC number; a module needs the turn to select NRPN |
| `ev_ctrl2_setup_knob` | take | 0x4003a700 (callback entry) | an encoder turn reaches the CTRL2 MIDI track SETUP callback, before the stock CC-number clamp | the CTRL2 callback has its own instructions and hook entry |
| `ev_ctrl1_setup_text` | take | 0x4003fb32 (CTRL1 draw 0x4003f9ac) | CTRL1 SETUP looks up a slot's value-name text in the CC name table 0x400be882 | the row must read `NRPN` and show its page's MSB, LSB and size |
| `ev_ctrl2_setup_text` | take | 0x4003f60c (CTRL2 draw 0x4003f490) | CTRL2 SETUP looks up a slot's value-name text in the CC name table 0x400be882 | the CTRL2 draw has its own instructions and hook entry |
| `ev_ctrl1_setup_press` | take | 0x4003fc44 | a knob is pressed on CTRL1 MIDI track SETUP | opens the NRPN page; stock's press on SETUP does nothing the module needs to keep |
| `ev_ctrl2_setup_press` | take | 0x4003f71c | a knob is pressed on CTRL2 MIDI track SETUP | the CTRL2 callback has its own instructions and hook entry |
| `ev_ctrl_value_send` | take | 0x4009eec8 (sends one page-1 value: `t`, `flat` 18 PB, 19 AT, 20-29 CC, `value`, `force`) | stock is about to send a MIDI track's knob value | one site covers a knob turn, an LFO, a p-lock and a scene, so an NRPN knob sends the same way in each |

Incoming CC receive is deferred; it needs the proposed `ev_midi_cc` hook from #2436 and its own claim and subscriber.
The existing take ABI binds one stock site to each index. Separate events let the CTRL1 and CTRL2 handlers replay the
right instructions and preserve each callback's register context without changing that ABI.

The SETUP events follow the precedent of `ev_arp_setup_knob` and `ev_arp_setup_text`: the first subscriber handles its
page and returns everything else to stock. The encoder callbacks receive the encoder and delta at 4(sp) and 8(sp);
the text callbacks expose the value-name index in d6. The order bands: 10-29 for a module that owns a slot's number,
40-69 for one that only observes.

## Sites found in the 1.40C image (2 December 2026)

The static reading used `m68k-elf-objdump -m m68k:cfv4e` on the main OS section, with
`address = 0x40000400 + file offset`. The later unit traces confirm the callbacks specifically identified below.

- **The page.** CTRL1 SETUP is a window. 0x40059620 builds it (or jumps to its destroy function when it exists) and
  keeps it at 0x400bc9ba; its descriptor holds the destroy function 0x400567e0 and the draw 0x4003f9ac. CTRL2 has the
  same layout: build 0x4005948c, destroy 0x400567b8, draw 0x4003f490 (its window address is not read yet).
- **MIDI-learn candidates.** The four records at 0x400bc6ec use 0x4004ad80, and the six at 0x400bc9e6 use
  0x4004acf8. On event 1, these set the learn index to 0-3 and 4-9 respectively and open an edit overlay through
  0x4006d57c; both call the CTRL1 redraw. This is a static reading, not a unit trace of the event that reaches them.
- **Correction: 0x4004ae08.** An earlier revision called this the CTRL value writer. It writes NOTE SETUP, redraws
  through 0x40036548 and sends bank and program changes. The CTRL writers and the CTRL2 row callback are instead
  listed in [MIDI_TRACKS.md](../sdk/octabam/docs/MIDI_TRACKS.md): 0x4003fd34, 0x4003f80c and
  0x4003f71c. The unit traces below locate encoder and press callbacks, but do not establish the full route to the writers.

## Sites already in use

- **0x4004ae08.** Midi Mode 2 detours this NOTE SETUP writer for its track-name editor. Leave its existing detour
  alone unless a shared NOTE SETUP hook is separately designed; do not attach the CTRL hook here on the assumption
  that it writes CTRL values. Confirm the actual shared sites and migration with its author before implementation.
- **0x4009eec8.** Midi Mode 2 calls this emitter, and MIDI Scenes calls it when a scene value changes. Neither call
  needs changing if the base owns the entry. A take for an NRPN-configured track and slot translates MIDI Scenes'
  value to NRPN instead of sending its stock CC; all other sends continue through stock. Verify both modules together
  on a unit before release, including a scene with and without an NRPN assignment.

## How NRPN uses them

- **Storage.** Stock clamps every Part byte of a MIDI track to its page's range, so an NRPN number cannot live there.
  The module keeps a sparse list in the project's `project.work` (`ev_project_load`, `ev_project_write`), keyed by
  bank, Part, track and slot, with the MSB, LSB and size. The stock CC byte of an NRPN knob holds 127, so with the
  module removed the knob falls back to a plain CC 127 and nothing breaks. A list entry marks the knob as NRPN.
- **Sending.** At `ev_ctrl_value_send` the module takes a value on an NRPN knob and sends CC 99 and CC 98 (only when
  the number differs from the last one sent on that channel), then CC 6 and, in 14 bit, CC 38, through stock's send
  primitive 0x40010bc8. Everything else returns to stock.
- **Value size and range.** Each NRPN knob stores its 7- or 14-bit wire format and its own maximum. A 7-bit value
  covers 0-127; a 14-bit value covers 0-16383. The Octatrack's 0-127 knob is rounded across 0..maximum, so a
  parameter with more than 128 values cannot expose every value. In 7-bit format send CC 6 alone; in 14-bit format
  send the scaled value's high seven bits as CC 6 and low seven bits as CC 38. The wire format remains a per-knob
  choice because receivers differ in whether they apply CC 6 alone or wait for CC 38.
- **Receiving (future).** If a future `ev_midi_cc` hook is added, the module can handle CC 99, 98, 6 and 38 for
  configured NRPN knobs, accounting for the project's auto channel and both CC DIRECT CONNECT modes, rather than
  matching only the track's output channel. Preserve stock handling for unrelated messages and mappings. A complete
  NRPN sets the knob's value through the
  page-1 writer 0x40054cd8 (`8 + t`, `20 + slot`), which calls 0x4009eec8; the module marks that write so
  `ev_ctrl_value_send` does not send it straight back out. The exact routing and consumption rules still need design
  and testing for both modes.
- **RPN and the rest.** CC 101 and 100 pass to stock, and an RPN select ends a pending NRPN select. Notes, clock,
  start, stop and SysEx are not touched.

## Owner's decisions and required checks

The owner approved building the four logical SETUP and send hook families now; do not wait for #2415 or #2702. Since
the current take ABI is one site per index, this implementation uses seven site-specific events and claims
`octatrack/93-99`. The registry currently ends at 90, so the entries start at 91; do not add placeholders for the
unmerged 91 and 92 claims. If either change lands first, merge it and renumber these entries before this pull request
merges. Draw the NRPN page through the CTRL1/CTRL2 text events, store settings per Part in `project.work`, and keep
the wire size and maximum per knob. The 7-bit encoder spans that maximum; 14-bit format does not add encoder
resolution. Incoming CC receive can be deferred; if included with its first subscriber, claim its index and tell the
proposer of #2436.

**Incoming CC, MKII, 3 December 2026.** On temporary development base
`ebc820ab7123f0ef4f9f59c36f9703009e2454ae676f866dab5a1c890462bfde`, with no modules loaded, MIDI track 1's
enabled CC1 was assigned CC7, its output channel was 1, and the project's auto channel was 11. With CC DIRECT
CONNECT enabled, channel 11 CC7 values 23, 96, 0 and 127 moved the knob to those values; channel 1 CC7 did not
move it from 107. With CC DIRECT CONNECT disabled, channel 11 CC7 did not move the knob, but CC36 values 96 and
32 did. This checks one knob, not all tracks or slots. Each message advanced the MIDI receive FIFO by three bytes;
as a separate positive control, channel 1 CC16 moved audio track 1's pitch with AUDIO CC IN enabled. The project's
direct-connect setting was restored, and the test Part matched its original bytes before restarting. The release base
does not permit the same memory check after restarting. The receive design must account for the auto channel and both
direct-connect modes; matching only the MIDI track's output channel would miss this observed input.

**Row trace, MKII, 4 December 2026.** On the same development base, a private, unkept probe
(`081b84b43ed1c76c99bdf883862c70c9856f3d8b55cfd50ba3d5a80c53faf8f4`) counted candidate entries and replayed the
displaced instructions. With no other modules loaded, pressing each CTRL1 SETUP CC1-4 knob advanced the counter at
0x4003fc44 by two per press; pressing each CTRL2 SETUP CC5-10 knob advanced 0x4003f71c by two. During those presses,
0x4004acf8, 0x4004ad80, 0x4003fd34, 0x4003f80c and 0x4004ae08 did not count. Turning each of those ten encoders
changed the displayed setup values but did not advance any of the seven counters. These observations identify the
tested press callbacks, not the encoder's route or every possible event. The probe rolled back without a logged crash,
stall, freeze or skipped track. The test Part matched its original bytes before restarting; after restart the installed
base reported zero saved and live modules.

**Encoder trace, MKII, 4 December 2026.** On the same development base, an expanded private, unkept probe
(`2ef58b0be602d572fec90e38307f60e2ddf671627622b022b39c59a694b2bf63`) counted nine candidate entries, with no
other modules loaded. One turn of each CTRL1 SETUP encoder C-F advanced 0x4003a7f4 once; one turn of each CTRL2
encoder A-F advanced 0x4003a700 once. Each corresponding press again advanced 0x4003fc44 or 0x4003f71c twice.
The counters at 0x4004acf8, 0x4004ad80, 0x4003fd34, 0x4003f80c and 0x4004ae08 stayed at zero during these actions;
that does not rule out other contexts. Static disassembly indicates that the two encoder routines stage and clamp
values; the counters alone do not prove their full route to the writers. The trial was deliberately interrupted and
reported a clean rollback, with no logged crash, stall, freeze or skipped track. The test Part matched its original
bytes before restarting; the installed base then reported zero saved and live modules.

An earlier expanded-probe attempt ended prematurely after USB suspension and could not confirm rollback. After a
restart, the installed base and empty set were verified. The successful retry kept the Mac awake, but does not prove
what caused the interruption.

## What comes next

The seven guarded entries are in `events.json`; regenerate with `python3 -B sdk/machines/octatrack/events.py --write`.
Check the MIDI-learn siblings and the route from the encoder callbacks to the writers. Build and run the base test
procedure on a unit with this exact build. After those hooks land in the cumulative
base draft, wire the MIDI NRPN module to the page-specific events and the shared value-send event. MIDI LEARN on an
NRPN knob writes a plain CC number through the stock writers; decide whether the module drops or keeps that knob's
NRPN entry, and test the chosen behavior. Add incoming CC receive later unless its hook is claimed and added with its
first subscriber; CC Map moves to `ev_midi_cc` as #2436 describes.
