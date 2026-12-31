# MIDI NRPN

Version 0.1.2-experimental · by @huupsel · a draft under private trial.

## Overview

A MIDI track's CTRL1 and CTRL2 knobs send only CC 0-127. The intended module adds NRPN after CC 127 in each SETUP list; pressing the knob opens its settings.

**Development draft:** the protocol, editor and project-data logic have host tests. A private RAM-only probe is
under test on the author's unit; it is not a complete release. Incoming MIDI feedback is deferred.

## Controls

Per MIDI track and knob (CTRL1 CC1-CC4, CTRL2 CC5-CC10):
- Number: CC 0-127 (stock), then NRPN. Default: stock's.
- NRPN MSB and LSB: 0-127 each, except 127/127 (the NRPN null selection). Default 0 and 0.
- Maximum value: set per knob, default 127. Map the Octatrack's 0-127 knob to the parameter's 0-maximum range,
  rounding to the nearest value (0-127 for 7-bit format; 0-16383 for 14-bit format);
  for example, 128 positions span 0-164 for NRPN 34, so 37 values cannot be selected.
- Value format: choose 7-bit ABS, 14-bit ABS or 14-bit REL. The Octatrack knob itself remains 7-bit.
- Relative mode: on a normal CTRL page, send VAL-M 63 and VAL-L 127 for a left turn, or VAL-M 64 and VAL-L 1 for a right turn, independently of maximum. This integration is experimental.
- In 14 REL, MAX shows `REL` and cannot be changed; the absolute maximum is kept for when you switch back.
- ABS and REL updates share a 30 ms minimum interval. Fast changes to the same knob are combined into the latest
  value or direction; intermediate ABS values and REL steps are skipped.
- Four CC numbers: the number MSB and LSB, and value MSB and LSB controllers default to 99, 98, 6 and 38.

## Usage

On the private trial, open CTRL1 SETUP or CTRL2 SETUP, turn a knob past `127 POLY ON` to select `127 NRPN`, then press the knob for the NRPN page. Turning back selects `127 POLY ON` again. The displayed number stays 127 because the stock CC field cannot store a separate number for NRPN; the two choices are distinct.

### Settings page (planned)

The editor has eight fields in two columns: MSB, LSB, mode, MAX and four CC numbers. Arrows move through the
fields, LEVEL changes the selected value, YES saves and NO cancels. Its host-tested state, key handling and
framebuffer drawing have adapters for the draft CTRL1/CTRL2 turn, press and text hooks. An earlier private probe
showed the editor on the author's unit. Absolute MIDI output is wired to an experimental
shared base service; the complete path is not yet tested.

### Messages (planned)

| Message | What the module does |
|---|---|
| Knob turn on an NRPN knob | The host-tested routing selects stock, silence or an NRPN packet for the configured track and slot. The mapping core prepares the configured number selectors and CC 6 for a 7-bit value; 14-bit format adds CC 38. Choose 14-bit for a receiver that commits only on CC 38, even when its range ends at 127. The private value-hook probe can submit an absolute packet to its experimental base; actual MIDI output remains untested. |
| Relative knob turn (experimental) | The module sends VAL-M=63 and VAL-L=127 for left, or VAL-M=64 and VAL-L=1 for right, rate-limited with ABS. Fast turns skip intermediate steps. It takes only the configured REL knob on the normal MIDI CTRL pages; held trigs, scenes, FUNC and windows stay with stock. The rate-limited REL output is not yet verified on a unit. |
| Incoming CC and RPN | A host-only parser exists; instrument feedback and routing are deferred. |

The intended behaviour for a knob set to a stock CC is unchanged; this has not been tested on the instrument.
In the host model, turning back from NRPN selects CC 127 without discarding the NRPN settings; turning forward
selects NRPN again. A retained, inactive mapping still occupies one of the 24 project entries.

## Quick tutorial

Once integrated, select NRPN on the chosen CTRL SETUP knob, press it and set the number, mode, maximum and
controller numbers to match the receiving device. YES saves the settings; NO discards the edits.

## Compatibility and limitations

Not known yet. Proposed shared CTRL SETUP and output hooks are in a draft base, not a released base. A safe shared
packet sender is implemented only in a private, unqualified base. Relative turns are taken before stock's value clamp.
The author reported that ABS rate limiting fixed excessive traffic on their unit, but REL now sends too few updates.
MIDI CTRL context and behavior at both limits still need verification on a unit.
The draft value-send hook alone does not establish sequencer coverage: MIDI Scenes has a CC loop that calls the
lower-level MIDI sender directly. The author reports that parameter locks and LFOs currently see CC 127 rather
than NRPN. Compatibility with the Scenes loop is untested.
The host-tested output adapter reads the current bank, Part's channel, live CC number and slot-enable bit for the
draft value-send hook. It is connected to that hook and the private base sender, but has not been tested end to end.

The per-knob maximum and scaled values are implemented in the host-tested core only. Parameters with more than 128
possible values cannot all be selected individually with one 7-bit knob. The project-file adapter has not been tested on the instrument. Relative playback, sequencer and automation paths remain unintegrated.

The host-only `project.work` format stores up to 24 mappings as versioned `#MODWERK_NRPN=` comment lines with
bank, Part, track, slot, number, bits, maximum, relative flag and four CC numbers, for example
`#MODWERK_NRPN=2:0:0:0:0:34:14:164:0:99:98:6:38`. Positions are zero-based. The host logic reads version 1
with default CCs, validates and stages all rows, and refuses duplicate, malformed or newer data. It also
reads and writes the earlier checksummed binary sidecar format. Retained inactive mappings use a version-2
sidecar (and version-3 comment lines); older code cannot read those newer records. The draft device adapter reads and writes
`nrpn.work`, copies saved settings to `nrpn.strd`, and keeps previous files in `nrpn.bak` and `nrpn.sbak`.
Write failures and invalid files report `NRPN FILE ERROR`; they do not establish that the main project save failed.
File operations are model-tested only and have not accessed a card on a unit.
The adapter rejects sidecars whose file length differs from the expected 370 bytes before reading or overwriting them.
The adapter serializes task access at interrupt level 4, leaving level-5 frames enabled; its masked time has not
been measured on the instrument. Lifecycle and snapshot calls must run serially on the card or engine task. The
adapter starts blocked until a project is loaded; the output integration must silence ambiguous CC 127 slots on
load errors. The integration must report conflicts and errors and preserve the original data. The base
already has shared project lifecycle notifications that modules can use for their own `.work` and `.strd` files.
The proposed comment format instead needs shared access to `project.work`; this draft must not take the existing
exclusive project hooks from other modules. Migration is not implemented.

The mapping preparation always includes selectors. Integration must send each complete packet without interleaving,
handle backpressure and keep DIN and USB output separate. The lower-level host-only cache is not used by mapping
preparation.

## Next session

- At least double the number of REL updates sent in the same time; the current rate is too low.
- Make sequencer parameter locks work with NRPN instead of CC 127.
- Make LFOs work with NRPN instead of CC 127.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Your own code under the licence in LICENSE. Name anyone whose work it builds on.

## Screens and audio

None yet.

## Develop

- Do not load this scaffold: it does not yet build an integrated NRPN module.
- Check it: `npm run module:doctor -- --draft midi-nrpn`. Its experimental lines must be green to share the draft; its release lines say what listing it needs.
- Before you write any code: no heavy ColdFire design. Audio work goes on the DSP, and nothing runs every frame that could run less often (docs/module-guides/README.md, Keep the ColdFire cheap). Measure the first build that plays with npm run device:price.
- Before you write ColdFire code: the traps in sdk/octabam/AGENTS.md, and docs/OCTATRACK_API.md for the hooks a module can use.
