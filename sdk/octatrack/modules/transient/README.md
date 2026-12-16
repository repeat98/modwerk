# Transient

Version 0.1.0-experimental · by Ignorato, ported from octabam · a draft, run on the owner's MKII (test procedure steps 6 to 11, 8 December 2026), not yet listened to.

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
- Run on the owner's MKII (TESTING.md), not yet listened to. Reported upstream, not seen here: Ignorato ran it on an MKII in octabam builds (3 October 2026).
- Its cost on the Modwerk base is not measured yet. Reported upstream: 166 cycles a sample by Ignorato's count (`DESIGN.md`), and about 267 in octabam's later stall-aware model after Yves Rosius's passes (19 November 2026); neither was measured on a unit.

## Tests and measurements

On the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

TRANSIENT is Ignorato's work: the design and its law (`DESIGN.md`), the float reference `transient_ref.py`, the DSP56300 code `transient.asm`, its tables and the render gate. Yves Rosius made the constant passes in `transient.asm` that load its small constants as short immediates. Both landed in octabam; this copy is octabam main at `ad1523f2`, under octabam's MIT licence (Copyright (c) 2026 Sam Banks), whose full text is in [LICENSE](LICENSE) and `upstream/LICENSE`. Sam Banks wrote the octabam SDK, schema and harness it is written against.

Modwerk's changes, recorded file by file in `import-record.json`:

- `transient.asm`, `transient_ref.py`, `DESIGN.md`: unchanged.
- `manifest.py`: this SDK's proof fields in place of octabam's evidence record (Ignorato's MKII run named in `proof_note`), no harness letter, the gate's path in this folder.
- `verify.py` (octabam's `tools/verify/verify_transient.py`): assembles the module and renders it in dsp_host itself, as Modwerk's VOID gate does, in place of octabam's audition image; every check, input and limit is unchanged.

The author's README is kept unchanged in `upstream/`.

## Screens and audio

Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with TRANSIENT selected at the bottom.](media/transient-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to TRANSIENT and press YES. The effect has no SETUP knobs.

![Octatrack FX2 page of TRANSIENT on track 2, pattern C02: ATCK, SUST, TIME, OUT and MIX at their defaults.](media/transient-fx2-page.png)

Press FX2 for its page. ATCK (A) and SUST (B) raise or soften the onsets and the tails, TIME (C) sets how long an onset counts, OUT (D) trims the output and MIX (E) sets dry and wet.

![Octatrack FX1 SETUP: the effect list with TRANSIENT selected at the bottom.](media/transient-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to TRANSIENT, YES.

## Develop

- Check it: `python3 -B sdk/drafts/transient/verify.py` (dsp_host gates against `transient_ref.py`), then `npm run module:doctor -- --draft transient`.
- Hear it: `npm run module:dev -- transient` builds it and tries it on your unit over USB.
