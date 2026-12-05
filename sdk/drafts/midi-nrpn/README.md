# MIDI NRPN

Version 0.1.1-experimental · by @huupsel · a draft, not tested on a unit.

## Overview

A MIDI track's CTRL1 and CTRL2 knobs send only CC 0-127. This module adds NRPN: past CC 127 in a knob's SETUP list comes NRPN, and pressing the knob there opens a small page for the NRPN number (MSB, LSB), value size and maximum. A knob set to NRPN sends and receives that parameter instead of a CC.

**Development draft:** the NRPN core has host tests. It is not connected to the instrument or installable.

## Controls

Per MIDI track and knob (CTRL1 CC1-CC4, CTRL2 CC5-CC10):
- Number: CC 0-127 (stock), then NRPN. Default: stock's.
- NRPN MSB and LSB: 0-127 each. Default 0 and 0.
- Maximum value: set per knob, default 127. Map the Octatrack's 0-127 knob to the parameter's 0-maximum range,
  rounding to the nearest value (0-127 for 7-bit format; 0-16383 for 14-bit format);
  for example, 128 positions span 0-164 for NRPN 34, so 37 values cannot be selected.
- Value format: choose 7-bit or 14-bit interpretation for the receiving device. The Octatrack knob itself remains 7-bit.

## Usage

Planned: on a MIDI track open CTRL1 SETUP or CTRL2 SETUP, turn a knob's number past CC 127 until it reads NRPN, press the knob for the NRPN page.

### Page fit (paper check)

A candidate page has four columns: `MSB`, `LSB`, `BITS` and `MAX`, with a value under each. Using a 4-pixel
character pitch (as used by the Octatrack Repitch widget), the longest values are `127`, `127`, `14` and `16383`:
12, 12, 8 and 20 pixels. Four 26-pixel cells starting at x=7, 35, 63 and 91 fit inside x=6–121, with gaps between
them; `BITS` is 16 pixels wide. With labels at y=12 and values at y=22, rows up to 7 pixels high also fit the
64-pixel screen without overlapping. This is a calculation, not a rendered page. Whether the agreed text hook can
provide that area, the actual font and spacing, encoder mapping and legibility still need an integrated build and
unit test.

### Messages (planned)

| Message | What the module does |
|---|---|
| Knob turn on an NRPN knob | The core sends CC 99 and 98 for a changed number, then CC 6 for a 7-bit value; 14-bit format splits the scaled value over CC 6 and CC 38. Choose 14-bit for a receiver that commits only on CC 38, even when its range ends at 127. Integration must serialize output and invalidate the selection cache when another sender changes it or a send fails. |
| Incoming CC 99, 98, 6, 38 | The core parses each channel separately: CC 6 yields a 7-bit value, and CC 38 completes a 14-bit value. It maps a matching value to the nearest knob position and clamps values above the configured maximum. The instrument's auto channel, both CC DIRECT CONNECT modes, routing and consumption still need integration and testing. |
| CC 101, 100 (RPN) | Passed through to stock. An incoming RPN select ends a pending NRPN select. |
| Every other CC, note, clock, start, stop, SysEx | Unchanged, as stock. |

A knob set to a CC number between 0 and 127 behaves exactly as stock.

## Quick tutorial

1. Set it up.
2. Change a control and hear what it does.
3. Get back to where you started.

## Compatibility and limitations

Not known yet. It needs base hooks that do not exist: the CTRL SETUP knob and draw, the outgoing knob value and the incoming CC. They are proposed on the cumulative Octatrack base draft, together with the shared CC-in hook of #2436, so it shares those sites with CC Map and the Midi Mode 2 draft instead of patching them. Its NRPN settings need the base's module-settings storage, because stock clamps the Part's CC bytes to 0-127.

The per-knob maximum and scaled values are implemented in the host-tested core only. Parameters with more than 128
possible values cannot all be selected individually with one 7-bit knob; MIDI receive feedback also rounds them.
The four-field page has only a paper fit check; the page, persistence, send and receive hooks have not been
implemented or tested on the instrument.

The proposed `project.work` format stores each configured knob as a versioned `#MODWERK_NRPN=` comment line with
bank, Part, track, slot, parameter number, size and maximum: for example, `#MODWERK_NRPN=1:0:0:0:0:34:14:164`.
Bank, Part, track and slot are zero-based. The core validates lines and rejects duplicate slots; the integration
must stage the full list and refuse to overwrite a malformed or newer-format project.

The sender's selection cache is per output stream and channel. Integration must serialize each complete packet and
lifecycle event, invoke `nrpn_tx_playback_start` at playback start and `nrpn_tx_project_load` on project load for
every output stream, and invalidate the affected stream on other senders' NRPN/RPN selections or failed sends.
These callbacks are host-tested but not connected to the instrument. Integration must also reset receive state on
Part or project changes so a partial message cannot set a knob in the new context.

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
