# FET76

Version 0.1.0-experimental · by MaMarko (Marko Brajković, GitHub braikomarko-hub) · imported from octabam · a draft, not tested on a unit as a Modwerk package yet.

## Overview

FET76 is a feedback peak limiter for one track, built around a FET gain cell. There is no threshold knob: INPT drives the track into a fixed threshold, the ratio buttons set how hard it holds, and the release follows the music (quick after a short peak, slower after held limiting). It suits the master track as the last stage of a chain, and works on single tracks too.

## Controls

| Page | Knob | Range and default | What it does |
|---|---|---|---|
| 1 | INPT | −30 … +30 dB, default 64 (0 dB) | Gain into the fixed threshold: more input, more limiting |
| 1 | OUTP | −30 … +30 dB, default 64 (0 dB) | Output gain after the limiter |
| 1 | ATK | 0–127, default 100 | Attack: 1 = 800 µs … 127 = 20 µs; 0 = OFF (no limiting, the amplifier stays in) |
| 1 | REL | 0–127, default 64 | Release after held limiting: 0 = 1.1 s … 127 = 50 ms; short peaks let go faster |
| 1 | RATI | 4:1, 8:1, 12:1, 20:1, ALL; default 20:1 | The ratio buttons; ALL is all four pressed in: lower threshold, slower attack, more grit |
| 1 | MIX | 0–127, default 127 | Dry/wet: 127 = the limiter alone, 0 = an exact passthrough |
| 2 | REV | LN, BLUE; default LN | LN = the FET linearised (clean); BLUE = the earlier revision, more 2nd harmonic |

## Usage

On an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to FET76 and press YES. The FX1 or FX2 key then shows INPT, OUTP, ATK, REL, RATI and MIX; REV is on the second page (FX SETUP).

## Quick tutorial

1. Put FET76 on the master track's FX2 (or any track's FX1 or FX2) and play the pattern.
2. Raise INPT until the loud hits are held down, then bring the level back with OUTP. Try RATI ALL and ATK 127 for the hard, gritty sound; lower MIX for parallel limiting.
3. MIX 0 is an exact passthrough; selecting NONE removes the effect.

## Compatibility and limitations

- Stereo-linked: the louder of the two channels drives one gain, so the image does not shift.
- No buffer and nothing outside its own state block: it runs beside any other module. The effect id is assigned by the Modwerk base at install.
- The ratios come out near 4, 8, 12 and 20:1 a few dB over the threshold. The buttons' thresholds at INPT 64, ALL's numbers, the size of the FET's harmonic and the coupling between the two release capacitors are the author's choices, not published values.
- Not tested on a Modwerk unit yet (see TESTING.md). Reported upstream, not seen here: octabam's record says the author's octabam images have carried FET76 on an MKI since 2 Nov 2026, mostly on the master track, with no defect noticed by ear.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

FET76 is MaMarko's module (Marko Brajković, GitHub braikomarko-hub): the idea, the listening and the tests on his unit. He wrote the code with Claude (Anthropic) in octabam, Sam Banks's Octatrack framework, from the published manual and specifications of a classic 1960s FET studio limiter. Ported from [sambanks/octabam](https://github.com/sambanks/octabam) `modules/fet76` at `ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2` under octabam's MIT licence, Copyright (c) 2026 Sam Banks, kept in full in [LICENSE](LICENSE). The DSP primitives in `fet76_ref.py` come from the same author's `modules/distorx/distorx_ref.py` at that commit. The original files are in `upstream/`, and every copied file is recorded with its SHA-256 in `import-record.json`.

What Modwerk changed: the base assigns the effect id (no octabam registry id or remix), `fet76.asm` is committed as octabam generated it (no `generate_asm.py` templating), and `verify.py` assembles and renders it directly in dsp_host with upstream's gates unchanged.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- fet76` builds it and tries it on your unit over USB.
- Check it: `python3 -B sdk/drafts/fet76/verify.py` (bit-exact against `fet76_ref.fixed()`, then the model's ratios, attack OFF, distortion and release) and `npm run module:doctor -- --draft fet76`.
- Before you change DSP code: the traps in sdk/octabam/AGENTS.md.
