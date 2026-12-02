# MIDI NRPN

Version 0.1.0 · by @huupsel · a draft, not tested yet.

## Overview

A MIDI track's CTRL1 and CTRL2 knobs send only CC 0-127. This module adds NRPN: past CC 127 in a knob's SETUP list comes NRPN, and pressing the knob there opens a small page for the NRPN number (MSB, LSB) and the value size (7 or 14 bit). A knob set to NRPN sends and receives that parameter instead of a CC.

**Design draft, nothing is built or tested yet.**

## Controls

Per MIDI track and knob (CTRL1 CC1-CC4, CTRL2 CC5-CC10):
- Number: CC 0-127 (stock), then NRPN. Default: stock's.
- NRPN MSB and LSB: 0-127 each. Default 0 and 0.
- Size: 7 bit (CC6 only) or 14 bit (CC6 and CC38). Default 7 bit.

## Usage

Planned: on a MIDI track open CTRL1 SETUP or CTRL2 SETUP, turn a knob's number past CC 127 until it reads NRPN, press the knob for the NRPN page.

### Messages (planned)

| Message | What the module does |
|---|---|
| Knob turn on an NRPN knob | Sends CC 99 (MSB), CC 98 (LSB), CC 6 (value MSB) and, in 14 bit, CC 38 on the track's channel. CC 99 and 98 are skipped when the number is unchanged since the last send on that channel. |
| Incoming CC 99, 98, 6, 38 on the track's channel | Consumed while an NRPN knob is set on that channel: they set that knob's value. Otherwise passed to stock unchanged. |
| CC 101, 100 (RPN) | Passed through to stock. An incoming RPN select ends a pending NRPN select. |
| Every other CC, note, clock, start, stop, SysEx | Unchanged, as stock. |

A knob set to a CC number between 0 and 127 behaves exactly as stock.

## Quick tutorial

1. Set it up.
2. Change a control and hear what it does.
3. Get back to where you started.

## Compatibility and limitations

Not known yet. It needs base hooks that do not exist: the CTRL SETUP knob and draw, the outgoing knob value and the incoming CC. They are proposed on the cumulative Octatrack base draft, together with the shared CC-in hook of #2436, so it shares those sites with CC Map and the Midi Mode 2 draft instead of patching them. Its NRPN settings need the base's module-settings storage, because stock clamps the Part's CC bytes to 0-127.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Your own code under the licence in LICENSE. Name anyone whose work it builds on.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- midi-nrpn` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft midi-nrpn`. Its experimental lines must be green to share the draft; its release lines say what listing it needs.
- Before you write any code: no heavy ColdFire design. Audio work goes on the DSP, and nothing runs every frame that could run less often (docs/module-guides/README.md, Keep the ColdFire cheap). Measure the first build that plays with npm run device:price.
- Before you write ColdFire code: the traps in sdk/octabam/AGENTS.md, and docs/OCTATRACK_API.md for the hooks a module can use.
