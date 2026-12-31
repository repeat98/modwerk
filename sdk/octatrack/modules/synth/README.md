# FM Synth — 0.1.8 experimental

FM Synth 0.1.8 fixes six reports. It needs base 0.8.6 or later and plays the same on bases 0.8.11 to 0.8.13, and nothing about its pages or saved data changes.

- **The first chord plays the right notes ([#590](https://github.com/repeat98/modwerk/issues/590)).** With a scale on, the first chord of a track could start on other notes than every later one.
- **The first note after PLAY follows HOLD and REL ([#710](https://github.com/repeat98/modwerk/issues/710)).** It rang on until the next trig. Keys played after STOP could end early for the same reason. Both take the length of a step from the project's tempo and the pattern's scale, so they also follow a tempo, a scale or a pattern you changed while stopped.
- **LFOs and scenes reach the envelope and the chord ([#883](https://github.com/repeat98/modwerk/issues/883)).** LFO 1 and 2 and scene locks now shape AMP ATK, HOLD and REL, and VOIC and CHRD. The crossfader sweeps VOIC and CHRD through every value between two scenes, and each applies at the next note. Found, and first fixed, by Jan Kolkmeier.
- **An LFO on PTCH moves as far as on FLEX (#883).** One unit of DEP is 0.2 semitone, as on FLEX; it was a whole semitone. **This changes a saved project that has an LFO on an FM track's PTCH: it now sweeps a fifth as far.** Set DEP five times as high to get the old sweep back, which reaches ±25 semitones at DEP 127. FLEX itself stops at ±12.8. PTCH's knob, trig locks and scene locks stay in semitones.
- **A muted FM track is silent in Mute Modes' DT-T and OTFX-T ([#777](https://github.com/repeat98/modwerk/issues/777)).** Its trigs, keys and MIDI notes start nothing while it is muted. A note already sounding at the mute plays on to the end of its HOLD, then fades with REL in DT-T and quickly in OTFX-T. With HOLD at INF it sounds until you press STOP or unmute and play the next trig.
- **The metronome no longer cuts notes ([#3213](https://github.com/repeat98/modwerk/issues/3213)).** With it on, every beat ended every FM note that still sounded. Notes now last as they do with the metronome off, and STOP and pause end them as before.
- **No click where a note starts over one that still sounds ([#2958](https://github.com/repeat98/modwerk/issues/2958)).** A trig, a key or a MIDI note over a sounding FM note made the wave jump for about a millisecond, in single notes and chords. It showed with the default HOLD and REL when notes follow each other closely, and with a Play Mode that plays them in another order. A note that had ended before the next one was clean already.
- **A key you let go no longer takes over a later note.** With LEG at POLY, a key pressed over a held one after its note had ended, or on a muted track, could make a later note at the same pitch ring on or end at once.
- **No note starts after STOP.** When a frame has no time for a note's start, base 0.8.11 starts the note a little late; older bases lose it. If you pressed STOP in between, FM Synth 0.1.7 could still play that note, for up to three quarters of a second. If you let go of the key or the MIDI note in between, a single note with HOLD at INF could ring on until the next trig or STOP. Neither note plays now.

FM Synth 0.1.7 softened bass attacks, ended held notes on STOP and skipped the oscillator loop when the last voice fades. This includes chords. On an MKII with HOLD and REL at INF, one STOP brought the FM render meter back to zero in mono and with a four-voice chord. See [TESTING.md](TESTING.md) for the comparison and remaining checks.

**Two limits observed on base 0.8.8.** After switching to FM SYNTH, the live sound can retain FLEX values even when the Part shows FM defaults. Move the SRC knobs and return them to the intended values if the first note sounds off. An open USB Audio stream can also make the base mute FM SYNTH to protect playback. Close the stream if the display says USB AUDIO STREAM.

FM Synth 0.1.6 is 0.1.5 built for Modwerk base 0.8.6. That base owns the 22 places in the Octatrack's code that FM Synth's engine hangs on as shared hooks, so 0.1.5, which patched them itself, is refused there; 0.1.6 subscribes to the hooks instead. A double press of the track key on an FM SYNTH track now opens the machine list. Its CPU price is 10 % of a frame a track (0.1.5: 4), as measured on base 0.8.6. Sound and controls are unchanged, and it needs base 0.8.6 or later. What follows describes 0.1.5, whose behaviour 0.1.6 keeps.

FM Synth 0.1.5 rests while nothing in the project uses it: while no track of any Part is FM SYNTH, no FLEX slot holds a legacy FMSYNTH sample and GLIDE is off, its frame-interrupt sites hold the stock bytes and the frame never enters its code. Picking FM SYNTH wakes it before the pick commits; a project load that brings an FM track wakes it within a UI tick. A silent FM track was meant to cost less, but on an MKII a track that had played notes still cost about 11 points of the frame interrupt on an empty pattern and while stopped; a fix is to follow (TESTING.md). Sound and controls are 0.1.4's (TESTING.md). Its CPU price, measured again on 0.1.5 on an MKII, is 4 % of a frame a track (0.1.4: 6), so the base's CPU budget no longer refuses an FM Synth track of a Part on its own.

## Overview

FM SYNTH is a dedicated track machine beside FLEX, STATIC, THRU, NEIGHBOR and PICKUP. It uses Tim Hastie’s octatrick v2.9 two-operator FM engine: a sine carrier with a sine modulator, feedback and an index-decay envelope. One to four paraphonic voices feed the track’s existing AMP, filter and effects.

Version 0.1.4 tells the Octatrack base what one playing track of FM Synth costs: 6 % of a frame, measured on an MKII with 0.1.3 (TESTING.md). The base's CPU budget then admits FM Synth on up to seven tracks of a Part, where it charged a machine that names no price 12 % and refused the fourth. The budget is in every Modwerk base from 0.7 on. Nothing else changes: sound, controls and the code are 0.1.3's.

Version 0.1.3 makes FM Synth cheaper on the CPU, above all while it is installed and on no track: a track the engine would not change never enters FM Synth's code, and which tracks need the engine is worked out once a frame. On an MKII with four sample tracks playing it costs about 3 points of the frame interrupt on no track (0.1.2: 19; TESTING.md has the readings). It also fixes track 1's LFO 3, which did nothing while FM Synth was installed. Sound and controls are meant to be unchanged: one FM Synth track recorded on an MKII matches 0.1.2 as closely as two takes of 0.1.2 match each other, and a FLEX track beside it is sample-identical. Chords, glide, MIDI and legacy FMSYNTH samples have not been checked on this version.

Version 0.1.2 fixed the MIDI chromatic selector stack imbalance and added 18.06 dB of source headroom before voice summing and stock AMP gain. It keeps the existing voices/envelopes and their relative levels; sounds play quieter at identical mixer settings. Increase track LEVEL or mixer gain as needed while checking the full mix. Effects, resonant filtering and the sum of multiple tracks can still clip.

The dedicated machine plays without a sample. On an MKII at 140 BPM, installing 0.1.5 with no FM track added 0.619 percentage points to the frame interrupt on MWREPROB/TARGET. The first FM note, two-way glide and a saved FLEX marker played on the unit. TESTING.md records the individual readings and the limits of the trial.

## Controls

| Page | Control | Initial value / range | Function |
| --- | --- | --- | --- |
| SRC A | PTCH | raw 64; −64…+63 semitones | Carrier pitch; chromatic and scale edits constrain notes. |
| SRC B | RATO | raw 12 = 1; 32 ratios 0.25…16 | Modulator/carrier frequency ratio; four raw values per position. |
| SRC C | INDX | 32; 0…127 | FM depth; 0 gives the unmodulated carrier. |
| SRC D | FINE | raw 64 = 0; −64…+63 cents | Fine pitch tuning. |
| SRC E | FDBK | 0; 0…127 | Modulator feedback. |
| SRC F | DEC | raw 40 ≈ 199 ms; 0…127 | Decay of modulation index, separate from amplitude. |
| LFO C | VOIC | effective 1; 1…4 | Paraphonic voices. Inherited raw values outside 1…4 normalize to 1. Applies at the next note, trig locks, scenes and LFOs included. |
| LFO F | CHRD | ----; 32 shapes × 4 inversions | Chord shape and inversion; raw `shape<<2 | inversion`. Applies at the next note, as VOIC. |
| AMP A | ATK | 4 · 0…127 | Fade-in time. The shortest ramp is about 6 ms at C4 and 16 ms at C2. |
| AMP B | HOLD | 32 ≈ 2¼ steps · 0…127 | Gate time from the trig, including the attack. INF waits for a new trig, key release, MIDI note-off or transport stop. |
| AMP C | REL | 64 ≈ 0.3 s · 0…127 | Fade after the gate closes. INF gives the longest fade, about 12 s from full level. |
| FUNC+AMP F | LEG | OFF / MONO / POLY | Retrigger or overlapping mono/paraphonic legato. |
| PROJECT > CONTROL > SEQUENCER | SCALE | OFF; 24 scales | Scale quantization of pitch edits and chromatic playing. |
| Same menu | ROOT | C; 12 roots | Key of the active scale. |
| Same menu | GLIDE | OFF; raw 0…127 | Pitch slide time, interpreted with LEG. |

The first time you pick FM SYNTH on a track it sets ATK 4, HOLD 32 and REL 64. Selecting it again keeps your settings. HOLD starts counting at the trig, so a short gate can end during a slow attack. For a sustained bass note, set HOLD to INF. Release the key to hear the REL fade. STOP or pause closes every open gate with a short fade, even with both HOLD and REL at INF. You can play again immediately while stopped.

Fast attacks round off at both ends and take roughly a carrier cycle on low notes, up to about 93 ms. This softens the click described in [#557](https://github.com/repeat98/modwerk/issues/557). A retrigger over a sounding mono note continues from its current level and phase. SRC DEC changes the modulation depth over time, independently of AMP.

LFO3 speed and depth become VOIC and CHRD. Each voice has its own gain envelope and shares the track’s filter and effects. See the [original author documentation](upstream/synth/README.md) for chord shapes, MIDI and keyboard recording.

## Usage

Start with one audio track and a simple trig pattern; the tutorial below selects the machine, shapes its sound and stops it.

### Quick tutorial: play FM Synth

1. Open a disposable project with FM Synth firmware. Select an audio track, hold FUNC and press SRC, select FM SYNTH with UP/DOWN and press YES. No sample is required.
2. Press SRC. Set RATO to 1 and turn INDX from 0 upwards to hear a sine tone acquire FM harmonics. PTCH transposes it; FINE tunes it in cents; FDBK adds feedback; DEC shortens the modulation envelope.
3. Place a trig and press PLAY. On AMP, set ATK for the onset, HOLD for the gate and REL for the fade. Try HOLD INF. Set VOIC and CHRD on LFO for chords. FUNC+AMP opens LEG.
4. Press STOP once while the pattern plays. A held FM note fades quickly. You can still play new notes while stopped. To return to samples, hold FUNC and press SRC, select FLEX or STATIC and press YES.

For scales and glide, open PROJECT > CONTROL > SEQUENCER. Select SCALE, ROOT or GLIDE with UP/DOWN and turn LEVEL. SCALE OFF restores unquantized pitch.

Trigs, note starts and stops come from the instrument’s existing sequencer and panel/MIDI paths. The audio oscillator necessarily advances at the audio sample rate, including live playing while transport is stopped; it is not a second sequencer clock. The upstream HOLD/chord/glide logic reads the stock tempo/track clock. Tempo changes, non-default track speed/length, swing and loop/pattern transitions are not tested in this version.

## Compatibility and limitations

OS 1.40C only. Parts store internal FLEX kind 1 plus `FM/1` in unused NEIGHBOR bytes, in both the live Part and its battery-RAM shadow. The chooser keeps the ordinary sample slots unchanged. A stock build reads the track as FLEX and cannot synthesize FM; select a stock machine explicitly before downgrading. Saved-file reload and migration from upstream marker projects are not tested.

The matching quantizer is bundled privately because FM shares its mailbox and scale accessor. Do not combine with the public Scale Quantizer or Analog BD: their hooks/caves overlap. The shared builders agree across 110 current configurations (31 built, 79 refused), including compatible companion modules. Only standalone FM playback is audio-tested; mixed builds have byte-parity evidence, not audio stress evidence. Legacy marker recognition remains in the upstream engine, but the verified route uses the dedicated chooser.

One-track mono/four-voice playback and MIDI selector recovery pass in emulation. Eight simultaneous audio tracks, modulation, external MIDI note/CC traffic, parameter locks, neighbouring sample playback, Part/pattern changes, save/reload and real hardware beyond the MKII trial above are untested. Do not infer real-time headroom or project persistence from the UI/storage smoke.

LFO1 and LFO2 list FLEX's destination names on an FM SYNTH track, because the machine's SRC page is a copy of FLEX's. Each name stands for the SRC knob in the same position: STRT is RATO, LEN is INDX, RATE is FINE, RTRG is FDBK and RTIM is DEC; PTCH is PTCH ([#589](https://github.com/repeat98/modwerk/issues/589)). On the LFO page SPD3 is VOIC and DEP3 is CHRD. PTCH, SPD3 and the AMP page's ATK, HOLD and REL are tested in the emulator; the other SRC destinations are not.

VOIC sweeps evenly between two scenes once you have set it: a track whose VOIC was never turned stores a value outside 1…4 that reads as 1, so the scene's voices come in only at the end of the crossfader. While you hold a scene, CHRD reads ---- as long as the track's own VOIC is 1; the locked chord plays all the same.

## Tests and measurements

See [TESTING.md](TESTING.md) for the MKII trial, ColdFire measurements and emulator results. The gallery and older headroom and MIDI selector checks come from previous builds. Developer listening and full qualification remain open.
The shared native platform reserves 1,707 × 6,144 = 10,487,808 audio-arena bytes. This reservation is not the module’s complete memory inventory. Chip worst-case cycles and complete memory bounds remain unknown. `qualification.example.json` is a pending worksheet, not publication evidence.

## Authorship and licences

Tim Hastie: FM engine, voices/chords, MIDI/legato and matching quantizer, pinned to `525f4b19b04dc3ba3f3bae3b25abbf48df34a10a` (v2.9). Sam Banks: octabam wrapper/platform, pinned to `949f3be15eae5d3d16a7682b9e3218d42f6c1284`. Jan Kolkmeier: the causes of #883 and their first fix ([#884](https://github.com/repeat98/modwerk/pull/884)), which 0.1.8's envelope, VOIC/CHRD and PTCH LFO changes follow. Modwerk contributors: dedicated chooser and Part validation, sample-free source/START transport, verification, docs and original SVG. Full MIT terms are in [LICENSE](LICENSE), with the author originals retained. The original import inventory is [synth-949f3be.json](../../../imports/synth-949f3be.json). The pending adaptations are recorded in [synth-fixes-273-264.json](../../../imports/synth-fixes-273-264.json).

No firmware, extracted stock byte blobs/tables, cards, RAM dumps or compiled images are distributed. Stock expectations resolve lazily from the verified developer-owned OS by address, length and SHA-256.

## Screens and audio


**Audio preview.** [Listen](media/audio-preview.mp3). A Vector-generated minor synth phrase at 128 BPM, entered as FM note locks. INDX sweeps 44→92 and FDBK 0→28, with Mini Verb in FX2 (DECAY 96, DAMP 58, MIX 36). One common gain, no added gaps or external samples. Captured from FM Synth 0.1.2 and Mini Verb 0.2.1 running in Octemu on a computer; no physical-hardware recording. VECTOR’s generator supplies the notes offline; the instrument sequencer plays the FM locks. Exact sequence, settings, image identity, panel walk and render details are in [audio-preview.json](media/audio-preview.json); [media rights](media/LICENSE.md) covers the generated audio.
These seven [earlier emulator captures](media/capture.json) show the same controls. See [media/LICENSE.md](media/LICENSE.md) for the interface rights declaration and [presentation/thumbnail.svg](presentation/thumbnail.svg) for original art.

![FM SYNTH is the dedicated sixth machine row in SRC SETUP.](media/ot-location.png)

![PTCH, RATO, INDX, FINE, FDBK and DEC replace the FLEX source controls.](media/ot-controls.png)

![VOIC and CHRD occupy the third LFO speed and depth controls.](media/ot-voices.png)

![LEG selects OFF, MONO or POLY on an FM track.](media/ot-legato.png)

![The privately bundled quantizer adds SCALE; this example selects MAJOR.](media/ot-scale.png)

![ROOT chooses the key; this example uses C.](media/ot-root.png)

![GLIDE sets pitch slide time; this example shows OFF.](media/ot-glide.png)

Only sanitized audio measurements are retained. The temporary Octemu WAV, card, battery file and firmware remain local and are excluded from the submission.
