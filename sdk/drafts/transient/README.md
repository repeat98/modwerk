# Transient

Version 0.1.0-experimental · by Ignorato, ported from octabam · a draft, not tested on a unit here yet.

## Overview

A transient shaper with no threshold. ATCK makes each onset punchier or softer, SUST makes each tail longer and roomier or tighter. It measures the shape of the sound's envelope in log2 units rather than its level, so the same setting does the same thing to a quiet hit and a loud one. No lookahead, no buffers.

## Controls

| Knob | Range | Default | What it does |
|---|---|---|---|
| ATCK | -64..+63 | 0 | Onset gain: up to +12 dB punch at +63, up to 12 dB softer at -64; 0 leaves onsets alone. |
| SUST | -64..+63 | 0 | Tail gain: up to +12 dB more ring at +63, up to 12 dB tighter at -64; 0 leaves tails alone. |
| TIME | 0..127 | 40 | How long an onset counts as the transient: 5 ms at 0 to 50 ms at 127. |
| OUT | -64..+63 | 0 | Output trim, -12 to +12 dB. |
| MIX | 0..127 | 127 | Dry/wet: 0 passes the track untouched. |

ATCK and SUST together stay within ±12 dB; OUT adds up to a further ±12 dB. With ATCK, SUST and OUT at centre, or MIX at 0, the track passes bit for bit.

## Usage

1. Select an audio track, hold FUNC and press FX1 (or FX2) for its SETUP page.
2. Turn LEVEL to TRANSIENT and press YES.
3. Press FX1 (or FX2) for the main page: ATCK, SUST, TIME, OUT and MIX.

## Quick tutorial

1. Put TRANSIENT on a track playing a drum loop.
2. Turn ATCK up: the hits get punchier. Turn it below centre: they soften.
3. Turn SUST down: the room and ring between the hits dry out. Set ATCK and SUST back to centre to hear the loop unchanged.

## Compatibility and limitations

- An insert on its own effect id, so no stock effect is replaced. It patches nothing in the stock OS and claims no keys or screens.
- Runs on FX1 or FX2 of any audio track. Above full scale the output clips; leave headroom when you boost a loud track.
- Not tested on a Modwerk unit yet. Reported upstream, not seen here: Ignorato ran it on an MKII in octabam builds (3 October 2026).
- Its cost on the Modwerk base is not measured yet. Reported upstream: 166 cycles a sample by Ignorato's count (`DESIGN.md`), and about 267 in octabam's later stall-aware model after Yves Rosius's passes (19 November 2026); neither was measured on a unit.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

TRANSIENT is Ignorato's work: the design and its law (`DESIGN.md`), the float reference `transient_ref.py`, the DSP56300 code `transient.asm`, its tables and the render gate. Yves Rosius made the constant passes in `transient.asm` that load its small constants as short immediates. Both landed in octabam; this copy is octabam main at `ad1523f2`, under octabam's MIT licence (Copyright (c) 2026 Sam Banks), whose full text is in [LICENSE](LICENSE) and `upstream/LICENSE`. Sam Banks wrote the octabam SDK, schema and harness it is written against.

Modwerk's changes, recorded file by file in `import-record.json`:

- `transient.asm`, `transient_ref.py`, `DESIGN.md`: unchanged.
- `manifest.py`: this SDK's proof fields in place of octabam's evidence record (Ignorato's MKII run named in `proof_note`), no harness letter, the gate's path in this folder.
- `verify.py` (octabam's `tools/verify/verify_transient.py`): assembles the module and renders it in dsp_host itself, as Modwerk's VOID gate does, in place of octabam's audition image; every check, input and limit is unchanged.

The author's README is kept unchanged in `upstream/`.

## Screens and audio

None yet.

## Develop

- Check it: `python3 -B sdk/drafts/transient/verify.py` (dsp_host gates against `transient_ref.py`), then `npm run module:doctor -- --draft transient`.
- Hear it: `npm run module:dev -- transient` builds it and tries it on your unit over USB.
