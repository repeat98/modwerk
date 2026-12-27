# Spectrum

Version 0.1.0-experimental · by Sam Banks (GitHub sambanks), with Yves Rosius · imported from octabam · a draft, run on the owner's MKII (test procedure steps 6 to 11, 8 December 2026), not yet listened to.

## Overview

A filter pedal for any audio track. MODE picks the filter: LADR, a 24 dB/oct Moog-style ladder that rings up to the edge of self-oscillation; SEM, an Oberheim SEM-style state-variable filter whose SHPE knob sweeps from low-pass through band-pass to high-pass; ISO, an isolator after Airwindows Capacitor2. An envelope follower and an LFO move the cutoff, and WDTH sets the stereo width. At its defaults it passes the track through untouched.

## Controls

| Page | Control | Range, default | What it does |
| --- | --- | --- | --- |
| 1 | FREQ | 0–127, 127 | Cutoff, 60 Hz to 15 kHz, an equal step per detent. LOW in ISO. |
| 1 | RES | 0–127, 0 | Resonance in LADR and SEM; COLR, the dielectric's colour, in ISO. |
| 1 | ENV | −64 to +63, 0 | Envelope follower onto the cutoff: up opens, down closes. LSP sets its release. |
| 1 | LDP | 0–127, 0 | LFO depth onto the cutoff. |
| 1 | LSP | 0–127, 64 | LFO speed, about 0.08 to 9 Hz, and the envelope's release. |
| 1 | WDTH | −64 to +63, 0 | Stereo width: −64 mono, 0 untouched, +63 doubles the sides. |
| 2 | MODE | LADR / SEM / ISO | The filter. |
| 2 | SHPE | 0–127, 0 | SEM only: 0 low-pass, 64 band-pass, 127 high-pass, an equal-power crossfade between them. Shows --- in LADR and ISO. |

## Usage

1. On an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to Spectrum and press YES.
2. Press the FX key for page 1; FUNC + the FX key for MODE and SHPE.

## Quick tutorial

1. Put Spectrum on FX1 of a drum track and turn FREQ down to about 60: the ladder closes over the hats.
2. Raise RES to 100 and ENV to +40: each hit opens the filter and it rings back down.
3. Set MODE to SEM and sweep SHPE from 0 to 127 to go from low-pass to high-pass.
4. Turn FREQ back to 127, RES to 0 and ENV to 0 (or select NONE) to get the dry track back.

## Compatibility and limitations

- Runs on FX1 and FX2 of any audio track. It takes no key gesture and no stock screen.
- Not yet measured or tested on a unit as a Modwerk package.
- Upstream reports (octabam's manifest, not Modwerk evidence): on 15 Nov 2026 Sam Banks loaded octabam's Spectrum on an Octatrack MKII as an on-demand effect, 12 of 12 runs without a stall over 251 loads. That build ran on FX1 only and still had VOWL; upstream also reports VOWL going silent once with RES up.
- Octabam's Spectrum also had VOWL, a formant mode. It is not here: Modwerk keeps one effect per module, and a vowel bank is a different effect. A Part saved with octabam's VOWL selected plays SEM.
- SHPE shows its number. Octabam printed LP / BP / HP at its stops with a formatter that read the menu descriptor's address, which a Modwerk USB package does not provide.
- MODE keeps its name and renames its neighbours; it does not reset knobs when you change it (octabam set ISO's LOW and COLR on a MODE turn).

## Tests and measurements

On the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

Sam Banks designed and wrote Spectrum in octabam; Yves Rosius worked on its stall and immediate-pass behaviour there. The filter laws come from audiojs/filter's `moogLadder` and `oberheim` (MIT, Dmitry Iv; Zavalishin's zero-delay forms) and Airwindows Capacitor2 (MIT, Chris Johnson), re-derived in octabam, not copied. `capacitor2_ref.py` is octabam's float transcription of Capacitor2 that ISO is checked against.

Ported from [sambanks/octabam](https://github.com/sambanks/octabam) `modules/spectrum` at `ad1523f2`, under octabam's MIT licence ([LICENSE](LICENSE), kept verbatim). The originals are in `upstream/`, each recorded with its SHA-256 in `import-record.json`.

What Modwerk changed: VOWL removed; it runs live on FX1 and FX2 (octabam ran FX2 as a dry pass and offered both slots through a SLOTS setting); no octabam store, settings or effect id (the base assigns one); SHPE uses a plain number; MODE is a name select. LADR, SEM and ISO are upstream's DSP code unchanged, and `verify.py` renders them bit-identical to the original.

## Screens and audio

Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with Spectrum selected at the bottom.](media/spectrum-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to Spectrum and press YES. Its SETUP page holds MODE (LADR, SEM, ISO) and SHPE, which reads --- outside SEM.

![Octatrack FX2 page of Spectrum on track 2, pattern C02: FREQ, RES, ENV, LDP, LSP and WDTH at their defaults.](media/spectrum-fx2-page.png)

Press FX2 for its page. FREQ (A) and RES (B) set the cutoff and resonance, ENV (C) moves the cutoff with the input, LDP (D) and LSP (E) set the LFO's depth and speed, WDTH (F) the stereo width.

![Octatrack FX1 SETUP: the effect list with Spectrum selected at the bottom.](media/spectrum-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to Spectrum, YES.

## Develop

- Hear it: `npm run module:dev -- spectrum` builds it and tries it on your unit over USB.
- Check it: `npm run module:doctor -- --draft spectrum` and `python3 -B sdk/drafts/spectrum/verify.py`.
