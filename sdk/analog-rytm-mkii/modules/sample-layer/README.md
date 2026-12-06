# Sample Layer

An Analog Rytm MKII mod by @chevyone. Version 0.2.0-experimental, for OS 1.74 on Modwerk's base.

## Overview

Sample Layer gives a track's sample an **engine**: a different way of playing it, chosen per sound. It works on the sample before its DAC, so the analog machine, the analog filter and the AMP envelope are left as they are, and AMP still shapes the whole sound. This version has three engines:

- **SAMPLER:** stock's sample playback, bit for bit. Every sound starts here.
- **TRANSIENT:** a drum processor for the sample alone: a punch or a soft attack, a decay, a band and a shift against the analog voice.
- **STRETCH:** the sample made up to 128 times longer at its own pitch, in grains, with the grainy sound of the time stretch on old hardware samplers. Its pitch moves apart from its length, also from chromatic notes.

The engine and its settings are saved with the sound.

## Controls

| Control | Action |
| --- | --- |
| SMPL | Steps through the SAMPLE pages as stock does, then the ENGINE page: stock's knobs, stock's waveform, ENGINE. On TRANSIENT: TRANSIENT's page, then ENGINE. |
| ENGINE page | The engine list, a SAMPLE ENGINE window in the middle of the page, with the cursor on the sound's engine. UP/DOWN or any knob moves the cursor, YES picks it and goes back to SMPL's first page (the engine's own), NO puts the cursor back. SMPL goes on to the first page. FUNC + SMPL is stock's sample list, as always. |

TRANSIENT's page:

| Knob | Control | Action |
| --- | --- | --- |
| A | PCH | Right of centre: a snap on the attack with a pitch blip of up to +2 semitones. Left: a fade-in of up to 40 ms that rises from up to 4 semitones low. 0 does neither. |
| B | DEC | The sample's decay from each trig, 4 ms to 3 s. INF (the top) is none. |
| C | BR | Stock's bit reduction. |
| D | SMP | Stock's sample slot. |
| E, F | BAS, WID | A band the sample passes through, drawn as one curve over E and F: BAS its base, WID how far it reaches above. |
| G | SHF | Delays the sample 0 to 30 ms after the analog voice. |
| H | LEV | Stock's sample level. |

STRETCH's page:

| Knob | Control | Action |
| --- | --- | --- |
| A | LEN | How many times longer the sample plays: x1.0 to x128, in steps of 2^(1/9). |
| B | GRN | The grains' size, 5 to 120 ms: short is metallic and buzzy, long is smoother. 28 ms by default. |
| C | PIT | The pitch, -24 to +24 semitones, without changing the length. |
| D | SMP | Stock's sample slot. |
| E | HP | A high-pass on the stretched sound, 20 Hz to 18 kHz; 0 is off. |
| F | LP | A low-pass, 20 Hz to 18 kHz; the top is off. |
| G | STA | Stock's sample start: where in the sample the stretch begins. It takes p-locks and scenes as stock's. |
| H | LEV | Stock's sample level. |

At LEN x1.0 and PIT 0, a trig on the sample's own note (no chromatic note, TUN at 0) plays the sample exactly as SAMPLER does, FIN and BR included, through HP and LP when they are set. Any other trig plays the grains: their pitch is PIT plus the chromatic note and TUN, rounded to semitones and kept to ±24, and the length stays as LEN sets it. The choice is made at each trig, so a knob turned while a sound plays reaches it at the next trig. The stretch runs from STA to END and then stops; AMP shapes it all the while, so set AMP's decay long (or INF) to hear all of it. SMPL steps from STRETCH's page to ENGINE: STRETCH has no waveform page.

## Usage

Choose the engine per sound, then shape the sample on TRANSIENT's page while a pattern plays.

### Quick tutorial

1. Put a sample on a BD track with an analog machine. Press SMPL until the ENGINE page (the third), pick TRANSIENT and press YES: TRANSIENT's page opens.
2. Turn PCH to the right while a pattern plays: the sample gets a sharper click on top of the analog body. Turn it to the left: the sample swells in softly.
3. Turn DEC down: the sample is only the attack of the hit while the analog part rings on.
4. Raise BAS and lower WID: the sample thins to a narrow band. Turn SHF up: the sample lands a little after the analog hit.
5. On the ENGINE page pick SAMPLER and press YES: the sound plays as stock's again.
6. Load a short one-shot, a voice for example, on any sound track and set AMP's DEC to INF. Press SMPL until ENGINE, pick STRETCH and press YES: the pad plays the sample exactly as before.
7. Turn LEN up: each hit plays the sample longer, at the same pitch, breaking into grains. Turn GRN down for a metallic buzz, up for a smoother smear.
8. Press CHRO for chromatic mode and play the pads: the stretched sound follows the notes at the same length. Turn STA to stretch another part of a long sample.

## Compatibility and limitations

- OS 1.74 on Modwerk's base only: it follows the base's AMP record (`ev_amp_record`) to restart DEC at each trig.
- It patches stock's call of the voice mixer (0x4012129a), which no other module or the base patches, takes hidden parameter ids 448 to 456, 458 and 459 (PCH is 459: Improved FX Routing has 445 to 447, Voice DAC 457), and answers SMPL's pages 4 and 5 while TRANSIENT or STRETCH is chosen. STRETCH shows stock's SMP, STA and LEV on its page.
- It adds a third SAMPLE page (ENGINE) through the core's page list, leaving every stock gesture as it is, and draws TRANSIENT's band over knobs E and F. On TRANSIENT and STRETCH, SMPL steps from the engine's page straight to ENGINE: neither has a waveform page. Every drawing goes dark with the screen saver.
- The settings cannot be p-locked or reached over MIDI: they live outside the sound's parameters.
- A change reaches a voice that is playing within about 50 ms.
- TRANSIENT runs in the audio interrupt for each voice whose track uses it, about 1.6 % of the audio block a voice at peak; SAMPLER, or TRANSIENT with every control neutral, costs nothing. With TRANSIENT on 7 tracks of a busy pattern the load reached 93 % and the Rytm's screen and keys grew slow: keep it to the tracks that need it.
- STRETCH replaces stock's sample render with its own grains on each voice that plays them: two grains a voice between trigs, up to four at a trig. It never skips a grain: when the audio block's load passes 86 % a voice keeps to two, so a trig's new grains take over the old ones. Its load was not measured. A neutral trig (LEN x1.0, PIT 0, the sample's own note) costs nothing.
- STRETCH's grains replace stock's playback, so FIN, BR and stock's loop apply only to a neutral trig. Its pitch is rounded to semitones.

### Mod storage

| Field | Scope | Bits |
| --- | --- | --- |
| `sample_layer_eng` | sound | 20 |
| `sample_layer_flt` | sound | 14 |
| `sample_layer_gx` | sound | 6 |
| `sample_layer_eng2` | sound | 1 |

`sample_layer_eng2` is the engine number's third bit (STRETCH is 4), a field of its own so sounds saved by 0.1.0 keep their settings. That is 41 of the sound's 56 bits: beside Voice DAC (39) a set does not link, so Voice DAC is in `compatibility.conflicts` and the configurator never offers both together.

## Tests and measurements

See [TESTING.md](TESTING.md): host tests of the render, and the author's unit for builds SL03 to SL29 and, for STRETCH, SX01 to SX04. The audio load was measured on the author's unit: about 1.6 % of the audio block a voice at peak. The tables in `src/tables.h` are written by `python3 tools/tables.py > src/tables.h`.

## Authorship and licences

Original work by @chevyone, with Claude Code: no code, samples or tables from any instrument. GPL-3.0-or-later ([LICENSE](LICENSE)). The screenshots are the author's captures of the Rytm's screen ([media/LICENSE.md](media/LICENSE.md)).

## Screens and audio

- [The engine list](media/engine-list.png): the ENGINE page's SAMPLE ENGINE window, SAMPLER, TRANSIENT and STRETCH.
- [STRETCH's page](media/stretch-page.png): LEN, GRN, PIT, SMP above HP, LP, STA and LEV.
- [TRANSIENT's page](media/transient-page.png): PCH, DEC, BR, SMP above the BAS/WID band, SHF and LEV.

No audio recordings yet.
