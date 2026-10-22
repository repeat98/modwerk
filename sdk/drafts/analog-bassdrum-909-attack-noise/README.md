# Analog BD 0.1.6 — 909 attack, noise and body measurements

The measurements behind Analog BD 0.1.6's 909: Skee Mask's private 70 BPM TR-909 direct-out recordings (the same three files as the [0.1.4 reference work](../analog-bassdrum-909-reference/README.md)) against the module's own float reference, `dsp909.Voice`. The native gates hold that reference to the DSP at −60 dB or better (`sdk/octabam/tools/harness/bd909.py`).

```sh
python measure.py --reference-dir '.../909 70BPM' --output new-report.json --refit
```

It needs numpy and scipy. It writes numbers only: [evidence/measure.json](evidence/measure.json) is the run for 0.1.6. The recordings, renders and any audio stay private.

What it measures, and what each result fed into `fit909.json`:

- **Noise.** The random part of same-setting hits (each hit minus the mean of the others), as band power over the first 36 ms. `--refit` refits the noise gain, both LP corners, ENV2 and the Attack floor from analytic band power.
- **Click.** Edge-aligned mean hits in the first 60 ms. `--refit` refits the body opening, pulse level, k0 and resonance at the click delay in `fit909.json`.
- **Sweep.** Per-hit sweep depth from zero crossings, with tau and the settled pitch shared. This sets `pitch.sweep_jitter`.
- **Cycle.** The steady body cycle as complex harmonics H1–H40 of hits 2–13. `fit909.json`'s `body.cycle` must equal it, which the report checks.
- **Third octaves.** Per-hit power over five windows, model minus recording.

Limits: one decay-modified instrument at one decay setting; intermediate knob positions are unknown; model figures are not hardware audio; above about 3 kHz after 60 ms the recording is at its background floor. Skee Mask is credited for the recordings, which are not distributed here or covered by the source-code licence.
