# BoomKick

## Overview

BoomKick is a kick drum SRC machine for the original Digitakt, OS 1.53 and 1.54, on Core 2.1 with Machine Pages. It appears in the SRC machine list next to the stock machines, and its audio goes through the Digitakt's regular AMP, filter, mixer and effects path, like any stock machine.

A near-pure sine starts slightly sharp and falls to its note. Its level decays along a curve the author measured on a vintage analogue drum machine, with that machine's light harmonic colour, and a filtered pulse makes the click. Machine Pages draws the SRC page with BoomKick's own names, ranges and defaults. BoomKick stores its values in SLICE's eight parameter slots, so they are saved with the project, can be locked per step, are LFO destinations and are reachable by MIDI CC and NRPN like any stock parameter.

Version **0.1.0-experimental**, by kettricken.

## Controls

Each control has BoomKick's own range and default, applied when a track switches to BoomKick. The defaults are the measured drum: 50 Hz, a 12 % pitch drop over 38 ms, T60 about 1.5 s.

| SRC knob | Control | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| A | TUNE | stock | 0 | Pitch; an untransposed note plays the drum at 50 Hz |
| B | PNCH | 0–127 | 0 | Punch: a fast pitch drop at the hit, from none to three octaves above the note, falling in 8 to 30 ms |
| C | TONE | 0–127 | 64 | Harmonic colour of the body, from a pure sine (0) through the measured drum (64) to four times its colour; also the click's level and brightness |
| D | TGHT | OFF, 1–127 | OFF | Tight: a low-cut that follows the note, from an octave under it to an octave and a half over it, for a leaner kick |
| E | DCAY | 0–127 | 64 | Decay: T60 from 0.1 s (64: about 1.5 s) to a minute at 126; 127 (INF) holds until the AMP envelope ends it |
| F | SWEP | 0–24 | 2 | Sweep, in semitones: how sharp the drum starts before it falls to its note (2 is the measured 12 %) |
| G | SWTM | OFF, 1–127 | 38 | Sweep time in ms: the time constant of that fall |
| H | CLIK | 0–127 | 64 | Level of the filtered attack pulse |

- **The AMP page** controls the note envelope as usual. DCAY sets how long the drum itself rings; the AMP decides how long you hear it.
- **TGHT** fades in and out over about 5 ms, so turning it while the kick rings makes no noise.
- **Velocity** scales the hit, and the track keyboard plays the drum chromatically.
- **LFO** destinations show BoomKick's names, grouped as `BOOM`.

## Usage

BoomKick is chosen per audio track, like any stock SRC machine, and played from the trig keys, the sequencer or MIDI.

### Where to find it

SRC machine list (FUNC + SRC), as BOOMKICK.

1. Use a build containing BoomKick for the original Digitakt on OS 1.53 or 1.54.
2. Select an audio track, press FUNC + SRC, choose BOOMKICK in the machine list and confirm with YES.
3. The SRC page then shows TUNE, PNCH, TONE, TGHT, DCAY, SWEP, SWTM and CLIK.

### Quick tutorial: a deep, punchy kick

1. Select an audio track, press FUNC + SRC, choose BOOMKICK and confirm with YES.
2. Place trigs: an untransposed note plays the drum at 50 Hz. Turn PNCH for a deeper, faster pitch drop.
3. Shape the body with DCAY and TONE; the AMP page still sets how long you hear it.
4. Return to a stock machine with FUNC + SRC.

## Compatibility and limitations

Requires Core 2.1 and Machine Pages. Built for OS 1.53 and 1.54. It claims SRC machine slot 11 (`machine:11`).

- **Tested on OS 1.54 only**, with Core 2.1 and Machine Pages, and once beside Note Accumulator. OS 1.53 is not tested.
- **Without BoomKick.** A project saved with a BOOMKICK track loads on a build without it; the track then plays sample 77 instead (author's report).
- **What it patches.** Nothing: BoomKick has no sites. It renders from Machine Pages' `ev_render_voices` event (order 20), right after the stock source voices and before the buffers reach AMP and filter. Machine Pages draws the page names, value texts, knob scaling and LFO names from BoomKick's page descriptor.
- **Memory.** 5,544 bytes in the shared mod memory; no fast SRAM. The engine computes its exponentials instead of reading tables.
- **Other mods.** Machine Pages, DigiChain and DigiSlicer patch the same parameter-range sites, so BoomKick cannot yet be combined with DigiSlicer, Digi Mono or Digi Poly. A shared range hook in the base would allow it.
- **Track count.** Three BOOMKICK tracks play cleanly at once on hardware (OS 1.54); from four it starts to lag. This is the author's report, without a DSP percentage.

## Tests and measurements

See [TESTING.md](TESTING.md) for the exact evidence and the checks still open. `bench/bench.py` renders the module's own C engine on a computer for quick comparisons; it is not hardware evidence.

## Authorship and licences

kettricken: design and code, with Claude Code assistance; the kick model comes from the author's own oscilloscope measurements. TGHT uses the Peaks SVF cutoff formula (Copyright 2013 Emilie Gillet, MIT). The Machine Pages layout and Digitakt glue follow STRING by Alez22 (MIT). Core 2.1, Machine Pages, the machine table and the SDK: irpina (elekloader).
Code: [MIT](LICENSE). Screens show Elektron's interface solely to document the modification. No Elektron firmware is included.

## Screens and audio

These captures show the **OS 1.54 build with Core 2.1, Machine Pages and BoomKick**, booted in the pinned digiemu with firmware-native drawing. See [capture provenance](media/capture.json) for hashes and panel inputs.

![BOOMKICK in the SRC machine list, below SLICE.](media/chooser.png)

![BoomKick's SRC page with its defaults.](media/src.png)

![Turning knob B (PNCH): the top line shows Punch=39.](media/src-punch.png)
