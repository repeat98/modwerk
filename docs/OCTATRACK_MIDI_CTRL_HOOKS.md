# MIDI track CTRL SETUP hooks and NRPN (design, for owner review)

Status, 2 December 2026: a proposal for the Octatrack's cumulative base. Nothing is built and nothing ran on a unit.
Every address comes from the reading of the 1.40C image in [MIDI_TRACKS.md](../sdk/octabam/docs/MIDI_TRACKS.md),
which was not run on a unit. Sites marked *not located* have no address yet: the entries, lengths and guards in
`events.json` are added once the base is rebuilt against a real OS file (CI has no firmware).

## Why

A MIDI track's CTRL1 and CTRL2 pages send CC 0-127 only. The first module, **MIDI NRPN** (draft #2538), adds NRPN
to those knobs: past CC 127 in a knob's SETUP list the value reads `NRPN`, and pressing the knob there opens a page for
the NRPN number (MSB, LSB) and the value size (7 or 14 bit). A knob set to NRPN sends and receives that parameter.

Stock offers no way to do this without patching its sites, and those sites are shared with other work: CC Map patches
the CC handler, and the Midi Mode 2 draft (`sdk/drafts/midi-cc-slots`) reuses CTRL1 SETUP's hidden bytes. Brain-style
modules that rename CTRL knobs reach the same page. So the sites belong in the base, and the NRPN module is the first
subscriber. It builds and works as the only module chosen.

## What is proposed

| Hook | Kind | Stock site | When | Why the base, not the module |
| --- | --- | --- | --- | --- |
| `ev_midi_cc` | call | 0x4000e79c (proposed in #2436) | an incoming CC reaches stock's CC handler | NRPN is the second subscriber after the post-FX2 filter: it **reuses** #2436's hook and adds none |
| `ev_ctrl_setup_knob` | take | *not located*: the encoder callbacks that call the writers 0x4003fd34 (CC1-4) and 0x4003f80c (CC5-10) | an encoder turns on CTRL1 or CTRL2 SETUP, before the writer's `cc <= 127` check | stock clamps at 127, so the number cannot go on without taking the turn |
| `ev_ctrl_setup_text` | take | the value-name lookups 0x4003fb32 (CTRL1 draw 0x4003f9ac) and 0x4003f60c (CTRL2 draw 0x4003f490) | SETUP is about to print a slot's value text (the CC name table 0x400be882, `%.8s`) | the row must read `NRPN` and, on its page, the MSB, LSB and size |
| `ev_ctrl_setup_press` | take | *not located*: the knob-press code near 0x4004ed74..0x4004ef24 handles the page-1 enable bits; SETUP's press is another path | a knob is pressed on CTRL1 or CTRL2 SETUP | opens the NRPN page; stock's press on SETUP does nothing the module needs to keep |
| `ev_ctrl_value_send` | take | 0x4009eec8 (sends one page-1 value: `t`, `flat` 18 PB, 19 AT, 20-29 CC, `value`, `force`) | stock is about to send a MIDI track's knob value | one site covers a knob turn, an LFO, a p-lock and a scene, so an NRPN knob sends the same way in each |

The three SETUP hooks follow the precedent of `ev_arp_setup_knob` and `ev_arp_setup_text`: a take hook that gives one
subscriber the turn or the draw, with `claims` limited to the slot it owns, and that replays stock for everything else.
Their prototypes mirror those two, with the slot (0-9) and the track as arguments. The order bands: 10-29 for a module
that owns a slot's number, 40-69 for one that only observes.

## How NRPN uses them

- **Storage.** Stock clamps every Part byte of a MIDI track to its page's range, so an NRPN number cannot live there.
  The module keeps a sparse list in the project's `project.work` (`ev_project_load`, `ev_project_write`), keyed by
  bank, Part, track and slot, with the MSB, LSB and size. The stock CC byte of an NRPN knob holds 127, so with the
  module removed the knob falls back to a plain CC 127 and nothing breaks. A list entry marks the knob as NRPN.
- **Sending.** At `ev_ctrl_value_send` the module takes a value on an NRPN knob and sends CC 99 and CC 98 (only when
  the number differs from the last one sent on that channel), then CC 6 and, in 14 bit, CC 38, through stock's send
  primitive 0x40010bc8. Everything else returns to stock.
- **14 bit.** The knob's value is one byte (0-127), so 14 bit gives the full parameter range, not finer steps: the
  module sends `value * 16383 / 127`. Finer steps would need the encoder's own resolution, which this does not propose.
- **Receiving.** At `ev_midi_cc` the module takes CC 99, 98, 6 and 38, and only while an NRPN knob is set on that
  channel. A complete NRPN sets the knob's value through the page-1 writer 0x40054cd8 (`8 + t`, `20 + slot`), which
  calls 0x4009eec8; the module marks that write so `ev_ctrl_value_send` does not send it straight back out.
- **RPN and the rest.** CC 101 and 100 pass to stock, and an RPN select ends a pending NRPN select. Notes, clock,
  start, stop and SysEx are not touched.

## Open questions for the owner

1. Are these four SETUP and send hooks worth the base's ABI, given three users (NRPN, Midi Mode 2, CTRL knob labels)?
   If not, NRPN stays a module that patches these sites and declares them as `uiClaims`.
2. Does a MIDI track's incoming CC change its knobs today, or does stock ignore it? NRPN receive assumes it does not;
   to be read from the image before any build.
3. One page for the NRPN fields drawn through `ev_ctrl_setup_text`, or a base-owned module page?
4. NRPN in `project.work` per Part (as proposed), or per project?
5. 14 bit as a scaled 7-bit knob, or wait for finer encoder steps?

## What comes next

After the owner answers: trace the three *not located* sites in the 1.40C image, add the entries to `events.json`
with their guards, regenerate with `python3 -B sdk/machines/octatrack/events.py --write`, and give each hook its
subscriber in the MIDI NRPN module (so `test_hook_coverage.py` passes). Test on a unit: the send, the receive and a
module removed while an NRPN knob is set. CC Map moves to `ev_midi_cc` as #2436 describes.
