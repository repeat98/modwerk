# Improved FX Routing

An Analog Rytm MKII mod by Nathaniel Pavel (@npp1993). Version 0.4.1-experimental, OS 1.74 with core-ar2 0.7. Named Audio In Routing until 0.2 (the id stays `audio-in-fx`).

## Overview

On stock the AUDIO IN jacks reach the sampler, its monitor and USB, EXT IN joins after the distortion, and the delay and the reverb return in stereo all the way down. Improved FX Routing plays AUDIO IN through the Rytm's own effects, and keeps the effects' low end in the centre.

Three knobs on the FX track's DISTORTION page, beside stock's DEL and REV return routing. D (STE, or MNO in mono) puts AUDIO IN in the analog mix before DIST and COMP, beside the drums. E (IFX) sends it to the delay and the reverb at once. They are parallel: what goes to DIST does not reach the effects unless E is up. F (SHPF, SIDE HPF: a high-pass on the side; named LOW MONO until 0.4.0) makes both returns mono below a frequency, OFF or 10 to 300 Hz: a ping-pong delay or a wide reverb keeps its width above it, and its bass sits in the middle, where the kick and the bass are.

All three are FX track parameters: they save with the kit and take parameter locks, scene locks and performance locks (Improved Modulation's QPER too). At 0, with nothing locked, the mod changes no audio word.

SIDE HPF high-passes the side (L - R) of each return at 24 dB an octave (a 4-pole Butterworth, 12 dB until 0.4.0) and leaves the mid (L + R) as it was, word for word: the returns sum to mono exactly as on stock. The corner shown is where the side is 3 dB down; an octave below it the side is 24 dB down, two octaves below 48 dB. It works on stock's delay and reverb and on any block that takes their place.

![The DISTORTION page with STE and IFX on knobs D and E](media/dist-page.png)

![After a tap of D: MNO and Input Mono](media/dist-mono.png)

## Controls

| Control | Where | Values |
| --- | --- | --- |
| STE or MNO | DISTORTION page, knob D | 0 to 127. AUDIO IN into the mix before DIST and COMP. 0 is off, 110 passes the converter's level unchanged, 127 is about 1.33x, +2.5 dB. |
| IFX | DISTORTION page, knob E | 0 to 127. AUDIO IN to both the delay's and the reverb's input, on the same scale. Balance them with the delay's and reverb's own pages. |
| SHPF (SIDE HPF) | DISTORTION page, knob F | OFF, or 10 to 300 Hz in 127 steps (each about 2.7 % above the last; 100 Hz is step 86). At the bottom of the range it only takes sub-bass rumble out of the returns' side. Below it the delay's and the reverb's returns are mono. Turning it on or off fades over about 11 ms; moving it sweeps without clicks. Shown in whole hertz, so up to four neighbouring steps below 40 Hz read the same; in scene and performance mode as a number, as stock shows locks there. |
| FUNC + turn | D, E or F on the page | D and E jump between 0, 110 and 127, F between OFF, 100Hz and 300Hz, paced as stock's VOL: a quick turn jumps, the next jump comes after about half a second, and slow single clicks do nothing. With a trig held it sets that trig's lock. |
| Trig + turn, scenes, performances | D, E or F on the page | Parameter locks, scene locks and performance locks, as on any FX track parameter. |
| Tap of encoder D | The page | Sums AUDIO IN to mono on both paths, and the knob reads MNO, the header Input Mono. Another tap goes back to stereo: STE, Input Stereo. Not saved: it starts stereo. Not with a trig, FUNC or NO held, a pad held in scene or performance mode, nor in running live recording. A hold or a press and turn is not a tap. |

The scale is squared, as stock's levels are, and 110 is the default of stock's VOL parameters. The same knob value runs about 2.5 dB hotter than a stock return, which reaches about 1.0x only near 127.

Stock's DEL and REV on the same page still route the returns: PRE runs a return through DIST and COMP, POST skips both. Stock's defaults are delay PRE and reverb POST.

## Usage

Patch into AUDIO IN L and R, not EXT IN. For the closest to a dry signal, raise D with AMT at 0: the signal still passes DIST and COMP.

### Quick tutorial

1. Plug a source into AUDIO IN L and R. Press FX, then FLTR.
2. Turn D (STE) up: the source plays through COMP and DIST.
3. Raise AMT to drive it. AMT distorts the drums too: DIST is one stage.
4. Turn E (IFX) up to send the source to the delay and the reverb.
5. Turn F (SHPF) to 100Hz with a wide delay or reverb playing: the low end of the tails moves to the centre.

### What it overrides and how it hooks in

No stock site in the audio: since 0.4.0 it subscribes to the base's `ev_fx_sends`, which runs once a block after stock has mixed both sends and before the delay runs, and adds AUDIO IN there (until 0.3.2 it patched the delay's entry, 0x4010da24, itself). So a module that replaces or feeds the delay or the reverb shares that moment instead of meeting it. It needs a Rytm base with that hook (after 0.7.1). Two hidden TEST parameter ids get new names, the FX track's category and the VOL bar's draw callback: 445 points at FX word 29 and 446 at FX word 0, the FX track's only words that stock saves and no stock parameter uses, and 446's default becomes 0. So stock saves, copies, clears, pastes and locks them as its own. The audio reads the engine's words for the two (0x8000fb98 + 2 x word), where stock has already applied parameter, scene and performance locks. One slot of stock's parameter page view (0x401cc3ec, a held trig's turn) goes through the mod so that FUNC + turn on a held trig jumps between the stops; every other id goes on to stock. The names of id 445 are rewritten in the id table for MNO.

SIDE HPF (`src/shpf.s`) takes no stock site. It runs from the core's `ev_render_out`, at the end of the audio block: by then the delay has written its return (0x80007c44) and the reverb its own (0x80007b44), and stock's two return mixers read both only in the next block, so the filter changes what reaches the returns and adds no latency. A delay or reverb block from the base's slots writes the same buffers. A buffer of zeros is left as it is: a resting delay holds its zeros without writing them again, and anything written there would stay. Knob F is hidden id 447, with the FX track's category, AMT's dial and range, and names SHPF and Side HPF. Its value lives in one of the FX words 38 to 41, which hold the kit's mod storage: the mod declares a 31-bit kit field, which always contains one whole word, and points id 447 at that word at each project load. The base saves edits of those words into the kit and their step locks with the pattern.

### Changes to stock flows

With all three knobs at 0 and nothing locked, both handlers return before touching a word. Nothing else in stock's flows changes.

## Compatibility and limitations

- AUDIO IN jacks only. EXT IN is an analog sum after DIST: no firmware switch reaches it.
- DIST is one analog stage, so AMT applies to drums and input alike.
- E feeds the delay and the reverb at one level.
- SIDE HPF keeps its value in 31 bits of the kit's mod storage. A set with a send effect (CHORUS, FLANGER and the like) has no room left there, so the set builder refuses Improved FX Routing beside a send effect.
- SIDE HPF's parameter locks are saved, and its scene and performance locks survive a power cycle or project load, on Rytm bases after 0.7.1 (the FX track's lock words in every variant, and a guard on stock's kit lock lists, which would otherwise store a lock on words 38 to 41 as one on the delay's TIME). On an older plain or voices base the parameter locks play but are dropped at the next save. The kit value saves on any base.
- Until 0.3.1 SIDE HPF (then LOW MONO) ran from 40 to 300 Hz. A kit value, parameter lock, scene lock or performance lock saved with 0.3.0 or 0.3.1 keeps its step, and the step plays lower now: what read 40Hz is 10Hz, 60Hz is 20Hz, 80Hz is 32Hz, 100Hz is 47Hz, 151Hz is 95Hz, 201Hz is 154Hz, 252Hz is 223Hz; 300Hz is still 300Hz. Set F again where the corner matters.
- Since 0.4.1 the side is 24 dB down an octave below the corner shown (12 dB before) and the same 3 dB down at it, so a value saved earlier keeps its corner and cuts deeper below it.
- Phase: the mid is never filtered, so mono and the sum of the returns are as stock's. The side alone turns, by up to 360 degrees from far below the corner to far above it (180 at the corner): around the corner the width that remains is shifted in time against the mid, as with any high-pass. The 2-pole of 0.4.0 turned it by up to 180 degrees.
- Far above the corner the sampled filter leaves the side a little wider than it came in: +0.46 dB with SIDE HPF at 300 Hz, +0.15 dB at 100 Hz and less below (0.4.0's 2-pole: +0.25 and +0.08 dB). On the unit 0.3.0's 2-pole read +0.2 dB at 2-4 kHz.
- With SIDE HPF at its lowest steps, a return that has faded to a few bits but not to silence keeps a steady offset of up to about -129 dBFS between left and right, depending on what played before (a model of the filter's arithmetic, as in 0.4.0; 300Hz leaves -158 dBFS). A return at exact silence is left untouched.
- A side within about 1.5 dB of full scale (L and R both that loud and opposite) clips in the filter just above the corner, where the filter takes out the most; 0.4.0 clipped there from about 2 dB below full scale. In a model a sine there stays clean to -2 dBFS, the mid is untouched, and the filter is back to normal once the loud side stops (within 4 LSB a quarter second later).
- SIDE HPF filters only the delay's and the reverb's returns: the drums, AUDIO IN through D and EXT IN keep their stereo.
- SIDE HPF takes 2.5 % of the audio block while both effects sound, measured on the author's unit (0.4.0, not measured there: about 1.8 % estimated; 2,800 instructions a block against 1,890 in rytm-emu's CPU core). At OFF it returns after 10 instructions and leaves every audio word as stock wrote it.
- Mono is not saved.
- Mono is L + R, so one cable in either jack plays at its level on both sides, and a loud stereo source can clip digitally, ahead of DIST.
- Level, noise and latency have not been measured on a unit. In rytm-emu a sine at -8.7 dBFS on AUDIO IN, D at 110, peaks at 4442 in the analog mix, against 5897 for the default kit's BD, 5362 for SD and 4489 for CH; 127 is 2.5 dB up.
- OS 1.74 only, with core-ar2 0.7.

## Tests and measurements

0.4.1's filter runs word for word as a model of its arithmetic (`tools/shpf_tables.py`) on rytm-emu's CPU core: -72, -48, -24 and -3 dB at an eighth, a quarter, half and all of the corner, at 10, 20, 40, 100 and 300 Hz. On the author's unit (SH02, by the test rig), with SIDE HPF at 300Hz on a ping-pong delay, the side of MAIN fell 41 dB at 30-60 Hz and 31 dB at 60-120 Hz (0.3.0's 2-pole: 28.5 and 19; the deepest an audio interface's inputs could show), the mid within 0.12 dB, PRE and POST alike.

On the author's Analog Rytm MKII (0.1.0: AC20, AC21; 0.3.0: LMC3, 0.3.1: IF33 and 0.4.0: FS50, by the test rig) and in rytm-emu, on the builds named in [TESTING.md](TESTING.md). 0.3.2's range (from 10 Hz) has run in rytm-emu and in a model of the filter's arithmetic only, not on a unit: the model gives -3.0 dB at the corner and -12.3 dB an octave below it at 10, 20, 40, 100 and 300 Hz. With 0.3.0's LOW MONO at 300Hz on a ping-pong delay, the side of MAIN fell 28.5 dB at 30-60 Hz and 19 dB at 60-120 Hz while the mid moved at most 0.06 dB. 0.4.0 on the unit: with BD's output in AUDIO IN and E at 127, a hit came back from the delay as echoes on MAIN, and none with E at 0. Level, noise and latency are not measured: the emulator models the analog stages roughly.

## Authorship and licences

Original code by Nathaniel Pavel (@npp1993), GPL-3.0-or-later ([LICENSE](LICENSE)). No stock code is included: patch preconditions are an address, a length and a SHA-256.

## Screens and audio

Screenshots are rytm-emu captures ([media/capture.json](media/capture.json)). No audio preview yet.
