# Beatbetterer

An original one-knob loudness enhancer for the Octatrack's FX1 or FX2 slot. It is a three-band
dynamics process with four voicings of the same job, not four unrelated effects and not a copy of any
product's circuit, code, presets or names.

## Controls

- **AMT** (page 1, knob A): the only continuous knob. `0` is the exact dry signal; `127` is the full
  effect. The blend is smoothed on the DSP.
- **MODE** (page 2, knob A): `PUNCH`, `GLOSS`, `SMOOT`, `TIGHT`. These four labels pick different band
  weights and gain targets inside the same process. A change glides in over about 20 ms.

## What it does

Each channel is split with two 48-bit one-pole low-passes at 250 Hz and 2.5 kHz into low, mid and high
bands that sum back to the input before any gain. A 255/256 peak follower watches each band and the
whole signal; four smoothed gains lift quiet bands, pull down loud ones and add a master lift. The wet
result is mixed with the dry signal in a 56-bit accumulator. At `AMT 0` the DSP takes a separate
sample-copy loop, so the output is bit for bit the input even for odd sample values.

The four modes are:

| MODE | Character |
| --- | --- |
| PUNCH | Low-weighted lift for kick and bass. |
| GLOSS | Top-weighted lift for hats, air and acoustic tracks. |
| SMOOT | Mid-forward for vocals and leads. |
| TIGHT | Held-back low end for busy loops. |

All audio work is on the DSP. The ColdFire only supplies the effect descriptor and forwards knob words.
There is no delay buffer, no bus client, no absolute Y memory and no read of firmware code or tables.

## Use

Select an audio track, hold **FUNC** and press **FX1** or **FX2**, turn **LEVEL** to `BEATTER` and press
**YES**. Press the FX key for **AMT**; hold **FUNC** and press it again for **MODE**. Start at `AMT 0`,
raise it until the track sits forward, and switch **MODE** to audition the four voicings. Returning
**AMT** to `0` gives the exact dry signal without removing the effect.

## Development status

Experimental. `verify.py` passes in `dsp_host`: the DSP is bit-for-bit identical to `reference.py` over
the defaults, the dearest setting, every `MODE`, knob automation, trig splits, LFO fraction bits, dirty
state, two instances and two different state seeds. It also proves exact dry at `AMT 0`, exact silence
and settled tails. The cycle meter read 7.0 executed instructions/sample at `AMT 0`, 364.7 unsplit at
the dearest setting and 368.9 with a one-frame trig split (about 1.17x stock SPRING REV in the same
harness). The static loop floor is 416 cycles/sample, four instances a core.

`npm run perf:audit -- check` passes: 4 x 416 = 1,664 of the 3,120 static cycles a core can spend, with a
clean eight-instance, two-core stress run under `-guard -dirty`. Its stock comparison is a justified note,
not a failure: 5.12x stock COMPRESSOR (the closest single-band function), 1.17x SPRING REV (the new-FX
cost target) and 37.96 instructions above the dearest stock effect. `npm run fx:audit` also passes at the
dearest setting: no clipping, no DC problem, aliasing at or below -65.9 dBc on the loudest test tone,
and digital silence after the input stops. A knob/preset comparison finds `AMT 0`, `AMT 64`, `AMT 127`
and all four MODEs distinct. Hardware testing, packaging, qualification and CPU price are still open.
See `TESTING.md`.

## License and attribution

MIT; see `LICENSE`. Original code and text by mayrakissa. No Image-Line, Maximus or Soundgoodizer
code, tables, presets or branding are included. Elektron firmware and stock OS files are never read,
extracted, committed or shipped by this module.
