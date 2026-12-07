# Sample Layer

An Analog Rytm MKII mod by @chevyone. Version 0.2.0-experimental, for OS 1.74 on Modwerk's base.

## Overview

Sample Layer gives a track's sample an **engine**: a different way of playing it, chosen per sound. It works on the sample before its DAC, so the analog machine, the analog filter and the AMP envelope are left as they are, and AMP still shapes the whole sound. This version has four engines:

- **SAMPLER:** stock's sample playback, bit for bit. Every sound starts here.
- **TRANSIENT:** a drum processor for the sample alone: a punch or a soft attack, a decay, a band and a shift against the analog voice.
- **STRETCH:** the sample made up to 128 times longer at its own pitch, in grains, with the grainy sound of the time stretch on old hardware samplers. Its pitch moves apart from its length, also from chromatic notes.
- **ELASTIC:** a loop at the project's tempo and the pattern's speed, at its own pitch. It finds the loop's tempo by itself, plays a part of it chosen in bars, and in GATE follows the pattern: each hit plays the part of the loop that falls on that step.

The engine and its settings are saved with the sound.

## Controls

| Control | Action |
| --- | --- |
| SMPL | Steps through the SAMPLE pages as stock does, then the ENGINE page: stock's knobs, stock's waveform, ENGINE. On TRANSIENT: TRANSIENT's page, then ENGINE. |
| ENGINE page | The engine list, a SAMPLE ENGINE window in the middle of the page, four rows at a time (it scrolls with the cursor, a bar at its right, when there are more), with the cursor on the sound's engine. UP/DOWN or any knob moves the cursor, YES picks it and goes back to SMPL's first page (the engine's own), NO puts the cursor back. SMPL goes on to the first page. FUNC + SMPL is stock's sample list, as always. |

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

ELASTIC's page:

| Knob | Control | Action |
| --- | --- | --- |
| A | SPD | 1/2, 1x or 2x: the loop at half speed, at the project's tempo, or double. 1x by default. |
| B | GRN | The grains' size, 5 to 120 ms, as STRETCH's. |
| C | PIT | The pitch, -24 to +24 semitones, without changing the speed; chromatic notes and TUN add to it. |
| D | SMP | Stock's sample slot. |
| E | LOOP | The part of the loop that plays: the whole loop, a half, a quarter .. 1/64, shown in bars (2, 1, 1/2 ..). |
| F | POS | Where that part starts, shown as bar.beat. A step is the part's own length, the next part of the same size; held with FUNC, a quarter bar. The part always stays inside the loop. |
| G | TRIG / GATE | Drawn as the two words in a frame, the one in use lit. TRIG: each trig plays the part from its start. GATE: while the sequencer plays, each trig or pad hit plays the part of it where the pattern is now. |
| H | LEV | Stock's sample level. |

ELASTIC takes the loop's own tempo from its name when the name holds a 2- or 3-digit number from 60 to 200 (one followed by "bpm" first: `bass_92bpm`, `loop_125_01`). Otherwise it takes the sample's length as a whole number of bars, 1/4 to 32, a power of two, at the tempo from 60 to 200 BPM nearest the project's: a 3.84 s loop is 2 bars at 125 BPM. It then plays the loop at the project's tempo and the pattern's speed, and follows both while they change. The part chosen with LOOP and POS loops while AMP holds the sound, so set AMP's decay long (or INF). GATE counts from the pattern's first step: with a pattern of 1 bar and a loop of 8, it plays the bar POS points to.

## Usage

Choose the engine per sound, then shape the sample on TRANSIENT's page while a pattern plays.

### Quick tutorial

1. Put a sample on a BD track with an analog machine. Press SMPL until the ENGINE page (the third), pick TRANSIENT and press YES: TRANSIENT's page opens.
2. Turn PCH to the right while a pattern plays: the sample gets a sharper click on top of the analog body. Turn it to the left: the sample swells in softly.
3. Turn DEC down: the sample is only the attack of the hit. Raise BAS and lower WID for a narrow band, and turn SHF up: the sample lands a little after the analog hit.
4. Load a short one-shot, a voice for example, on any sound track and set AMP's DEC to INF. Press SMPL until ENGINE, pick STRETCH and press YES: the pad plays the sample exactly as before.
5. Turn LEN up: each hit plays the sample longer, at the same pitch, in grains; GRN down for a metallic buzz. Press CHRO and play the pads: the notes keep the same length.
6. Load a drum loop whose name holds its tempo (for example loop_125.wav), set AMP's DEC to INF, pick ELASTIC on ENGINE and press YES: the loop plays at the project's tempo, at its own pitch.
7. Turn LOOP down to play half, a quarter of the loop; turn POS to move that part along it, a step at a time (with FUNC a quarter bar).
8. Turn G to GATE and play the pattern: each hit plays the part of the loop that falls on that step. On ENGINE, SAMPLER and YES give back stock's playback.

## Compatibility and limitations

- OS 1.74 on Modwerk's base only: it follows the base's AMP record (`ev_amp_record`) to restart DEC at each trig.
- It patches stock's call of the voice mixer (0x4012129a), which no other module or the base patches, takes hidden parameter ids 448 to 456, 458 and 459 (PCH is 459: Improved FX Routing has 445 to 447, Voice DAC 457), and answers SMPL's pages 4 and 5 while TRANSIENT, STRETCH or ELASTIC is chosen. STRETCH shows stock's SMP, STA and LEV on its page, ELASTIC stock's SMP and LEV, and draws its TRIG/GATE switch over knob G.
- ELASTIC reads, without writing, what the base's clock reads: stock's tempo, the playing pattern and its speed, and the sequencer's step and pulse; and the sample slots' names. GATE follows the pattern's place, not the song's: a loop longer than the pattern plays only the part POS points to. A sample with silence at its start or end can be read at the wrong tempo: name it with its tempo.
- It adds a third SAMPLE page (ENGINE) through the core's page list, leaving every stock gesture as it is, and draws TRANSIENT's band over knobs E and F. On TRANSIENT, STRETCH and ELASTIC, SMPL steps from the engine's page straight to ENGINE: neither has a waveform page. Every drawing goes dark with the screen saver.
- The settings cannot be p-locked or reached over MIDI: they live outside the sound's parameters.
- A change reaches a voice that is playing within about 50 ms.
- TRANSIENT runs in the audio interrupt for each voice whose track uses it, about 1.6 % of the audio block a voice at peak; SAMPLER, or TRANSIENT with every control neutral, costs nothing. With TRANSIENT on 7 tracks of a busy pattern the load reached 93 % and the Rytm's screen and keys grew slow: keep it to the tracks that need it.
- STRETCH replaces stock's sample render with its own grains on each voice that plays them: two grains a voice between trigs, up to four at a trig. It never skips a grain: when the audio block's load passes 86 % a voice keeps to two, so a trig's new grains take over the old ones, and past 92 % it starts one a window. Its load is ELASTIC's. A neutral trig (LEN x1.0, PIT 0, the sample's own note) costs nothing.
- STRETCH's grains replace stock's playback, so FIN, BR and stock's loop apply only to a neutral trig. Its pitch is rounded to semitones.
- ELASTIC uses STRETCH's grains, always: about 9 points of the audio block a voice, measured on the author's unit (TRANSIENT takes 1.6). On a project already near the top of the load meter one ELASTIC or STRETCH voice can make the Rytm's screen and keys slow: keep them to one or two tracks. Past 92 % of the block they start one grain at a time, which sounds rougher but costs half. Its pitch is rounded to semitones and it plays at most 4 times the loop's own speed.

### Mod storage

| Field | Scope | Bits |
| --- | --- | --- |
| `sample_layer_eng` | sound | 20 |
| `sample_layer_flt` | sound | 14 |
| `sample_layer_gx` | sound | 6 |

STRETCH and ELASTIC are engines 2 and 3, the numbers 0.1.0 already played as SAMPLER, so they fit the engine's two bits and a sound saved with them plays as SAMPLER on 0.1.0. That is 40 of the sound's 56 bits, which leaves room for LFO RND's 16. Beside Voice DAC (39) a set does not link, so Voice DAC is in `compatibility.conflicts` and the configurator never offers both together.

## Tests and measurements

See [TESTING.md](TESTING.md): host tests of the render, and the author's unit for builds SL03 to SL29 and, for STRETCH, SX01 to SX04, for ELASTIC SY01 to SY11. TRANSIENT's audio load was measured on the author's unit with 0.1.0: about 1.6 % of the audio block a voice at peak. STRETCH's and ELASTIC's are in TESTING.md. The tables in `src/tables.h` are written by `python3 tools/tables.py > src/tables.h`.

## Authorship and licences

Original work by @chevyone, with Claude Code: no code, samples or tables from any instrument. GPL-3.0-or-later ([LICENSE](LICENSE)). The screenshots are the author's captures of the Rytm's screen ([media/LICENSE.md](media/LICENSE.md)).

## Screens and audio

- [The engine list](media/engine-list.png): the ENGINE page's SAMPLE ENGINE window, SAMPLER, TRANSIENT, STRETCH and ELASTIC.
- [ELASTIC's page](media/elastic-page.png): SPD, GRN, PIT, SMP above LOOP, POS, the TRIG/GATE switch and LEV.
- [STRETCH's page](media/stretch-page.png): LEN, GRN, PIT, SMP above HP, LP, STA and LEV.
- [TRANSIENT's page](media/transient-page.png): PCH, DEC, BR, SMP above the BAS/WID band, SHF and LEV.

No audio recordings yet.
