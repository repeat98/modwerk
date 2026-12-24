# Improved AMP

## Overview

Module for the Analog Rytm MKII, OS 1.74. It reworks the AMP page: HLD runs from no hold to AUTO
without cutting the attack, as a length in steps that follows the tempo, ATK, DEC and REL get one curve of round times
(0.1 ms steps up to 3 ms, 10 s at the top) and show them, OVR gets a fine low end, and SOUND SETTINGS > ENV RESET gains AMP and
AMP+FILT, which restart the amp envelope from silence on every sequenced trig without a click. The
FILTER envelope's ATK, DEC and REL get the same curve and times. It is always on: there is no switch.

## Controls

| Control | Stock | With Improved AMP |
|---|---|---|
| AMP HLD | 0 = AUTO, 1..127 = 15.6 ms .. 16 s from the trig, 7.8 ms steps to 250 ms | 0 = no hold, 1..126 = a hold in steps of the track, counted on the Rytm's clock, so it follows the tempo, the track's speed and an external clock: 0.005 to 124 steps (0.67 ms to 15.5 s at 120 BPM, 1x), fine at the short end (0.080 steps at 15, 0.411 at 31, 1.21 at 46, 2.38 at 57, then about 6 % a value). Thirteen values sit exactly on 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16, 32 and 64 steps. 127 = AUTO. The decay never starts before the attack reaches the top. A hold ends on a block (0.67 ms), the OS's smallest hold step |
| AMP HLD's number | 0..127 | the hold in steps, three digits: 0.005, 0.080, 0.125, 0.5, 1, 1.05, 2.38, 21.0, 124, AUTO. The same at every tempo and speed, as the hold is |
| AMP ATK, AMP DEC, FILTER ATK, FILTER DEC, FILTER REL | stock's curves: about 5 ms steps at the low end of an attack and 8 ms of a decay, 30 s and 45 s at 127 | one curve of round times. 0 is as fast as the hardware goes. Value 1 is the shortest time that plays as its own, measured on the unit: AMP ATK, AMP DEC and FILTER ATK 0.5 ms, FILTER DEC and REL 1 ms. From there 0.1 ms steps to 3 ms, 0.2 to 5, 0.5 to 10, 1 to 20 and 2 to 30 ms, then equal steps of about 9 % to 10 s at 127. AMP DEC 127 stays INF |
| AMP ATK, DEC, FILTER ATK, DEC, REL's numbers | 0..127 | times: an attack's full ramp, a decay's or release's time to -60 dB; AMP DEC 127 = INF |
| FUNC + turn on HLD | jumps to AUTO | stops at 0, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16, 32, 64 steps and AUTO |
| AMP OVR | the overdrive's control rises evenly with the knob, so most of the distortion arrives in the first few values | the same range, 0 and 127 as stock, spread so the distortion rises evenly: stock's first step takes about eight knob values, stock's 12 sits at 64. The number stays 0..127 |
| SOUND SETTINGS > ENV RESET | OFF, FILTER | OFF, AMP, FILTER, AMP+FILT. With AMP in the value, the amp envelope restarts from silence on every sequenced trig and retrig: the voice fades out just before the trig |

## Usage

Shape short, clicky transients and tight holds by ear and by number, dial in a little overdrive, and
let a long sound restart cleanly on every step.

### Quick tutorial

1. Press AMP. Turn DEC down: the knob shows its time to -60 dB, in 0.1 ms steps below 3 ms.
2. Turn HLD to 0: the decay starts as soon as the attack peaks. Turn it up: the knob shows the hold in steps of the track (1 is one step), and the hold follows the tempo. At the top it reads AUTO (decay from note-off).
3. Hold FUNC and turn HLD: it stops at 0, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16, 32 and 64 steps, then AUTO.
4. Turn OVR up from 0: the first values add drive gently.
5. On an analog BD sound set ATK to about 12ms and DEC to 1000ms or more, and place trigs on every second step. Press PLAY: the attack is heard on the first trig only.
6. Open the SOUND menu (FUNC + MUTE) > SOUND SETTINGS and set ENV RESET to AMP: every trig now fades in at the ATK rate, without a click.

## How it works

- `src/pre-fade.s` and `src/pre-fade.c` subscribe to the base's amp record hook `ev_amp_record`
  (`amp_env_commands` 0x40109c24, every voice every block) at order 20. Once a block the scan looks at
  each track's queued trigs (stock holds up to three a track: with swing or micro timing a trig is
  queued while the one before still waits) and running retrig series; a voice whose next trig is at most 10 blocks
  (6.7 ms) away, on a sound with AMP in ENV RESET, gets a fade record in place of stock's: a ramp at a
  fixed rate from the current level to silence (about 2 ms from the top of a hold), held there until
  the trig. Stock's own attack, which
  ramps from the current level, then starts from silence on time.
- A queued trig is judged by the sound it will play: its sound lock's pool sound, or its kit's sound
  for the track. A trig of the kit the track's sound already came from loads no sound in stock, so it
  is judged by the track's sound as it stands, an ENV RESET edit included. A retrig keeps the sound of the trig that started it. Mutes and solo are read as stock
  reads them when a trig fires. Stock fires one queued event a track a block, the lowest slot of those
  due first, and steps a retrig series one tick a block, a block later when a queued event took the
  track's turn; the scan counts the blocks the same way.
- A retrig is faded for only while its series lasts: a trig's retrig length is counted down as stock
  counts it, and the track's next trig that plays a note ends the series as it does in stock. The hit
  that would fall on the series' end never plays, so the last hit keeps its tail.
- `src/amp-write.s` subscribes to the same hook at order 50 and calls `improved_amp_voice`, except for
  a voice whose record repeats the last one it took when that one changed nothing (an idle voice, a
  decay at its end): an idle unit makes no C call there. A fade record passes through unchanged.
- `improved_amp_voice` (`src/improved-amp.c`) follows each voice's amp level from the records sent (the
  level lives in the voice hardware) and sets the state stock moves to: after a trig 1 (gate, AUTO) or
  2 (timed); in the timed state it ends the hold when the hold's steps have passed and the level is at the
  top. A one-pole decay is followed slightly fast, so the attack is never thought done early.
- HLD in steps: once a block the scan reads the musical clock (0x8000fe54: stock moves it by twice
  the tempo word a block and keeps it running while the sequencer is stopped; on an external clock
  the tempo word follows the master, as seen on the unit) and leaves what it moved.
  `improved_amp_voice` adds that to each holding voice and ends the hold at
  `improved_amp_hold_steps[HLD]` steps of the voice's track: a step is the pulses of the track's speed
  (the pattern's, or the track's own in ADVANCED scale; stock's table at 0x401db6f8), 900,000 clock
  units each. No hold time is worked out from the tempo, so a change of tempo or speed reaches a
  running hold in the block it happens. A clock that stands for more than 12 blocks (8 ms) is counted
  on at the tempo word's rate, and a tempo word that is no tempo as 120 BPM, so a hold always ends.
- The curve is `tools/curves.json`, a list of 128 times an envelope (FILTER DEC and REL share one). The
  two table scripts below read it, and `tools/check_tables.py` checks that the tables in the source are
  theirs and that every knob text is its list's time, none twice on a knob.
- ATK's rates come from `atk_rate` (`tools/atk_table.py`, 16-bit packed): `improved_amp_voice` writes
  them into the attack's records (the trig's and each held block's) as they are sent.
- FILTER ATK's rates come from `improved_amp_flt_atk` (same script, 32-bit words): a `ptr` site in
  `build.json` points stock's lea at 0x4010d2a8 (the filter attack table, read for the attack record
  and the state counter alike) at it.
- DEC, REL and HLD: `tools/dec_table.py` builds `improved_amp_amp_dec` and `improved_amp_flt_dec`
  (128 words each), and `ptr` sites point stock's leas at them: the amp decay record (0x40109bee) and
  the filter decay and release records (0x4010d342, 0x4010d3b2, 0x4010d3da). Two byte sites make
  stock's hold compare (0x40109bc2 and 0x40109bce) compare its counter with 0x7fffffff, out of its
  reach, in place of the hold table's entry, so stock never ends a timed hold: only
  `improved_amp_voice` does. (Up to 0.1.1 a `ptr` site pointed it at a 512-byte table of that value.) Stock's tables stay where they are,
  unread by the OS. The AMP table is built for the VCA's
  0.918x decay speed, the filter's for 1.00x. Three tables also allow for the hardware's own ends:
  a short attack is heard 0.125 ms shorter than its ramp and a short decay 0.125 ms longer than its fall
  (0.25 ms for the filter's decay and release), and the texts say what is heard. The same script builds `improved_amp_hold_steps`, the
  hold in steps x 225,000 (a quarter of the clock's units in a step at one pulse a step). The hold is
  counted once a block (0.67 ms), so every hold is a whole number of blocks.
- OVR: `src/ovr.s` replaces stock's reader of the knob's live value (0x40109b14, once a voice a block)
  and looks the overdrive's control up in a 129-point table, interpolated between points so LFOs and
  performance moves stay smooth. `tools/ovr_table.py` builds the table from a sweep of the stage's
  distortion measured on the unit: knob k gives the stock value whose distortion rise is k/127 of the
  whole.
- Sample previews: stock's two preview routines (the sampler's and GLOBAL > SAMPLES') lock AMP HLD to 0 and
  DEC to 16 on the voice they play. `src/preview.s` replaces those four writes: HLD 127, AUTO, and the first DEC
  value of `improved_amp_amp_dec` that is no shorter than stock's 16.
- New sounds: a data site sets AMP HLD's default in stock's parameter list to 127, AUTO (stock: 0, its AUTO).
- ENV RESET's values: two byte sites, as in Env Reset Amp. 0x400bcf8a lets the setter keep the amp
  bit, 0x400ef8d6 makes the menu step by one. The setting is the sound's byte, saved with it.
- The knob texts come from core-ar2's `core_params` text for ids 50..58. HLD's is its table value in
  steps, the same at every tempo. HLD's FUNC jump is its parameter record's jump function (id 57,
  +0x4c/+0x50).

## Changes to stock flows

| Change | For whom | Why | Neighbouring flows |
| --- | --- | --- | --- |
| AMP HLD 0 is no hold and 127 is AUTO (stock: 0 is AUTO, 127 is 16 s). HLD is a length in steps that follows the tempo and the track's speed (stock: a fixed time). ATK, DEC and REL follow a new curve, 10 s at the top (stock: 30 and 45 s). | Anyone with the module installed, including projects made on stock. | A hold that starts at zero and grows with the knob, a hold that stays the same part of a step when the tempo moves, and resolution at the short end, need the knob's values to mean new lengths. | Saved sounds and projects play their stored bytes on the new curves (no migration); MIDI CC follows the knob. |
| AMP OVR's values 1..126 give less drive than the same number on stock; 0 and 127 are unchanged. | Anyone with the module installed, including projects made on stock. | Stock packs most of the overdrive's range into the first few values. | Saved sounds keep their OVR byte and play it on the new curve; LFO, velocity and performance depths to OVR move along the same curve. |
| FUNC + turn on HLD stops at 0, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16, 32 and 64 steps, then AUTO (stock: jumps to AUTO). | Anyone who uses the FUNC jump on HLD. | Quick access to holds on the step grid. | Other knobs' FUNC jumps are unchanged. |
| ENV RESET steps OFF, AMP, FILTER, AMP+FILT (stock: OFF, FILTER). | Anyone who opens SOUND SETTINGS. | The amp envelope's restart is a setting of the sound, beside the filter's. | OFF and FILTER behave as stock. With AMP, a sounding voice is silent for up to about 7 ms before each sequenced trig. |

The module is always on. Saved values keep their bytes and are read the new way: a project made on
stock plays HLD 0 as no hold (was AUTO) and HLD 127 as AUTO (was 16 s), HLD 1..126 as lengths in steps at
the tempo, ATK, DEC and REL on the new curve (the same byte is a different time, shorter than stock's nearly everywhere) and OVR on its new
curve. MIDI CC follows the knobs. A new or cleared sound, a cleared AMP page and a new project start with HLD on
AUTO, as on stock (from 0.2.0; a sound made with an earlier version, and stock's PRESETS project, keep their HLD 0,
no hold). Stock's sample
previews (FUNC + YES in the sampler and in GLOBAL > SAMPLES) ask for stock's HLD 0 and DEC 16; the module gives
them its AUTO and the same fade of about 170 ms, so they sound as on stock. There is no migration:
removing the module plays a project made on stock as before. A sound made here with HLD on AUTO, as every new one
starts, holds for about 16 s on stock: once the module is gone, turn its HLD to 0, stock's AUTO.

The ramps stay as stock makes them: the attack is a straight line in amplitude, decay and release are
exponential (straight lines in dB). A choke or stop still fades over stock's fixed ~43 ms.

## Compatibility and limitations

It needs Modwerk's Rytm base with the amp record hook. It takes the amp record through `ev_amp_record`,
points stock's envelope table reads at its own tables, keeps stock's hold compare from ending a hold,
replaces the OVR reader and two bytes of the ENV RESET menu, sets the hold and decay that stock's two sample previews
lock, and changes AMP HLD's default to AUTO (sites in [upstream/README.md](upstream/README.md)), and subscribes to `ev_tick`. Claims:
FUNC + turn on AMP HLD, the value text of AMP ATK/HLD/DEC and FILTER ATK/DEC/REL, the AMP page picture,
SOUND SETTINGS ENV RESET's values, the amp and filter envelope tables, the amp hold compare, the
overdrive's control, the sample previews' two locks and AMP HLD's default. It
needs no other module. It cannot be installed with Env Reset Amp, whose ENV RESET values it carries:
the configurator offers one or the other.

- ENV RESET AMP acts on trigs the Rytm schedules itself. Pad hits, MIDI notes and the first trig
  after PLAY play as stock: the envelope carries on from its level.
- With AMP set, a sounding voice falls silent up to about 7 ms before each sequenced trig; a retrig
  roll faster than twice that gets half its spacing to sound.
- A retrig hit that lands less than 7 ms before the track's next trig starts and is faded out again
  at once.
- A lock trig without a note that fires within the fade before a trig makes stock load the kit's
  sound again on that trig. If the track's ENV RESET was changed since, the trig is judged by the
  changed value: its fade can be missing or late (read in the code, not tested).
- A pad roll (RTRG held) ends the moment the pad is let go, which nothing announces: let go within
  the fade before the roll's next hit, the last hit's tail is cut short.
- On a pattern change stock clears trigs it had queued past the change. One cleared within the fade
  before it leaves a dip of at most 7 ms where no trig follows (read in the code in part only).
- On external MIDI clock, a clock tick that arrives late shortens the next fade by as much; after a
  tick 6 ms or more late, the next trig plays as stock. A retrig series' last hit that falls within a
  block (0.67 ms) of the series' end can be judged wrong either way there: faded for and not played,
  or played without a fade.
- HLD counts straight steps on the clock: swing and micro timing do not move a hold's end, and a pad's
  or MIDI note's hold is counted from that hit. On an external clock a hold follows the master's tempo
  (on the unit, sequencer stopped: one step held 165.5 ms at 90 BPM and 101.5 ms at 150 BPM). When the
  master stopped, the Rytm kept its last tempo and the hold with it. Should the clock itself stand
  (read in the code for a sequencer waiting on a master's tick), the hold runs on after 8 ms at the
  tempo word's rate; that was not seen on a unit.
- A hold ends on a block: a hold shorter than a block (0.67 ms; the lowest values above 120 BPM, or
  at a speed above 1x) lasts one.
- A sound saved with 0.1.3 or earlier plays its ATK, DEC and REL bytes on the new curve, so its times
  change (the top was 30 to 45 s, now 10 s). Nothing converts it.
- Times are calibrated to one Rytm MKII and were measured on its BD and SD on 22 December 2026 (TESTING.md).
  Its VCA runs faster than the OS's timing model, so the tables are built for attacks at 0.967x and decays at
  0.918x; the filter's are built for 1.00x. AMP ATK plays 2 to 4 % long from 2.4 ms on. Another unit may differ slightly. HLD is counted on the OS's clock and held
  its steps within 1 ms.
- The first value of each knob is the shortest that played as its own there; it sounds up to 15 % longer than
  its text (FILTER DEC and REL 23 %). From 0.8 ms (FILTER DEC and REL 1.9 ms) the texts were right within 4 %
  up to 3 s; at 8.4 s AMP DEC played 5.5 % short. At 0 the hardware still takes about 0.45 ms for an AMP attack, 0.35 ms for a
  FILTER attack and 0.9 ms for a FILTER decay or release; an AMP decay at 0 is shorter than the method can
  read (0.6 ms).
- OVR's curve comes from one unit's overdrive, measured with one sound. On the unit its level rise
  follows the design (8 gives stock's 1, 64 stock's 12, the ends unchanged); it has not been judged by
  ear yet (TESTING.md).
- A module that times a note by AMP DEC's table must read the table address the OS code holds at
  0x40109bf0, not stock's 0x401ee61c: with this module that address points at the new table.
- A timed hold ends when the voice gets the hold's own record (a full-level ramp) and has reached the
  top. Another module that rewrote that record's level for a holding voice, beyond a fade, would keep
  the hold from ending; none does today, and the base's amp record hook allows it, so such a module
  would list this one in its conflicts.
- On stock firmware a sound saved here plays the stock way: the old curves, HLD 0 = AUTO, HLD on AUTO = a hold of
  about 16 s, and ENV RESET's amp bit ignored. Every new sound from 0.2.0 is saved with HLD on AUTO.
- Unit results: TESTING.md.

## Tests and measurements

0.2.0's curve was recorded on the author's MKII on 22 December 2026, with the filter's own whistle as the
tone: ten hits at 23 values of each knob, on BD and SD. Each of them played as its own length, from
the knob's first value on ([TESTING.md](TESTING.md)). This version alone ran on it from RAM the same
evening: the envelopes, the screens, both sample previews, a cleared sound page and a kit saved and reloaded.
What follows is the earlier versions' record; their DEC, REL and ATK values were on the old curves.

The envelope curves and the pre-fade were measured on the author's Analog Rytm MKII over USB in earlier
builds (EV04 to EN05), with rytm-emu for the screens ([TESTING.md](TESTING.md)): AMP DEC within 0.7 %
of its text from 5 ms, AMP HLD within 0.1 ms, FILTER ATK within 0.3 %, FILTER DEC and REL 1.5 % (the
method's); with ENV RESET AMP every one of 493 sequenced hits and retrigs on a decaying voice fell to
silence before its trig. A voice still at the top of its hold or attack did not until 0.1.3: on 4 December
2026 a voice at the top reached silence about 2 ms after its fade started, 4 to 5 ms before the hit, on BD
HARD and two other BD machines. This version ran on the same unit under the author's automated USB test rig, 25 cases, on 9, 10
and 11 November 2026; this source, with the hold in steps, on the evening of 11 November (image IL05:
this source on a development base with a USB test link, loaded to RAM). HLD 42 held 125.0 ms at 120
BPM, 166.5 ms at 90 BPM and 83.0 ms with the track at 3/2x (one step: 125, 166.7, 83.3), and read 1 each
time; FUNC + turn showed its 13 stops and AUTO. The other cases read as before: lengths by DEC and
AUTO, OVR's level curve, the FILTER times, and ENV RESET AMP's fade before sequenced trigs, retrigs,
swung, micro-timed and sound-locked trigs, with none for MIDI notes, muted trigs, lock trigs and trigs
whose condition fails. The package's own image (IA14, the plain base, no link) ran from RAM with MIDI
notes and CCs only: 0.125, 0.5, 1, 2 and 4 steps held 16.5, 63.5, 126.0, 250.5 and 500.5 ms at 120 BPM.
On an external MIDI clock (sequencer stopped) one step held 165.5 ms at 90 BPM and 101.5 ms at 150 BPM.
Not run on a unit: the sequencer running on an external clock, a tempo change during a hold, NORMAL
scale mode, the sequencer on the flashed image, a pattern change inside a fade. The comparison with stock ran on the earlier source, 10 November. On 12
November, after a review made only the module end a timed hold, the hold and pre-fade cases passed
again (IL06), and a hold follows HLD turned to or from AUTO during a note. The package's own image
(IA15) was then flashed: it booted, pad hits held their step, HLD and ENV RESET AMP came back after a
project save and load and after a power cycle.
Memory: 8,636 bytes of the shared mod area (the plain base 8c2aecf9 alone leaves 3,695,068, with this module 3,686,432; 0.1.3 takes 8,556 there).
Load, on the author's unit with the sequencer stopped (TESTING.md): the audio block was 67.4 to 67.5 %
busy with this module, where the base alone read 65.8 % earlier that day: about 1.6 points, about 1.0 of
them in the amp record entries, which run every block for every voice (0.1 point more than before the
hold in steps, not traced). An idle voice makes no C call there, the trig scan returns after reading
the queue's times while nothing is near, and the OVR reader reuses its last answer. With a pattern
playing it was not measured.

## Authorship and licences

Nathaniel Pavel (@npp1993): Improved AMP, its curves, knob texts, OVR curve and the pre-fade. MrScruff:
the original ENV RESET AMP mod (rytm-mods 0015-env-reset-amp), whose design and ENV RESET sites this
module carries. Iced-Cream: Env Reset Amp, its elemod port (rytm2_mods), which this module started
from. irpina: Elekloader and core-ar2. GPL-2.0-only ([LICENSE](LICENSE)). The source names firmware
addresses only; no Elektron firmware is included.

## Screens and audio

Screenshots are rytm-emu captures of build IA24 (0.2.0), this package linked alone on the Modwerk base
([media/capture.json](media/capture.json)). No audio preview.

![AMP DEC reading a time](media/decay-time.png) ![AMP HLD reading steps](media/hold-steps.png) ![ENV RESET at AMP](media/env-reset-amp.png)
