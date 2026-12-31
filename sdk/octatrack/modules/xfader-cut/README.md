# Xfader Cut

Version 0.3.0-experimental · by @jonathanwardle1992-beep · tested in an emulator and on one MKII, where its owner listened to it; not tried on a MKI.

## Overview

The crossfader cuts a track instead of fading it. On stock, a scene's volume for a track is MIN or MAX, and the crossfader blends between the two scenes. This adds one step past each: MIN* and MAX*. With a star, the track plays at full level until the fader reaches the end that silences it.

## Controls

Two volumes can be cut, and each track can use either or both:

| | PRE: AMP XVOL | POST: XLV |
|---|---|---|
| Set it | hold SCENE A or B, turn encoder F on the AMP page | hold SCENE A or B, turn LEVEL |
| Where it cuts | before the track's effects: delay and reverb tails ring out | after them: tails are cut too |
| CUE, and a recorder set to the track | cut there too | not cut: stock takes them before the track level |

MIN* is four clicks past MIN, MAX* four clicks past MAX. One click back from a star returns to MIN or MAX.

| Side A | Side B | Result |
|---|---|---|
| no lock, MAX or MAX* | MIN* | silent only at the B end |
| MIN* | no lock, MAX or MAX* | silent only at the A end |
| MIN* | MIN* or MIN | silent at both ends, full in between |
| MAX | MIN | stock's fade |

One MIN* is enough. A star on either side means no fade: between the ends the track is always at full level.

## Usage

Hold SCENE A or B and turn LEVEL, or encoder F on the AMP page. Stock's own box shows the value with its star.

As soon as one of the two scenes has a star, the box also draws the track's volume over the crossfader, the A end on the left and the B end on the right. The line is high where the track plays and low where it is cut, so you see at a glance whether it cuts at A, at B or at both ends. On XVOL it takes the knob's place, on XLV it sits under the value. With no star on either side both boxes look as on stock.

## Quick tutorial

1. Play two tracks, the first with a delay on it.
2. Select the first track, open the AMP page, hold SCENE B and turn encoder F down to MIN, then four clicks more: MIN*.
3. Select the second track, hold SCENE A and set encoder F to MIN* the same way.
4. Move the crossfader end to end: the two tracks swap at the ends, both play in between, and the delay rings out after its track is cut.
5. Set the same on LEVEL instead, and the delay is cut with the track.
6. To go back, turn one click up: MIN fades again as on stock.

## Compatibility and limitations

- OS 1.40C, over USB on the Modwerk base only: the base takes the module out of the audio frame while it rests (`ev_in_use`). There is no card-image build of it.
- Audio tracks only.
- While no star is set in the bank's four Parts, nor in the scenes still playing from the last one, the module rests: its code is out of the audio frame. A star that arrives without the encoders (a paste, a load) takes effect at the next UI tick, some milliseconds later.
- A star is stored in the Part's own scene lock, so it is saved with the project. MIN* is 1. MAX* is 126 in XLV and 119 in XVOL. A project with stars opens without the module, on the base and on the official OS, and they fade like MIN and MAX.
- Without the module the ends are not quite MIN and MAX: MIN* leaves the track at 1 of 127, very quiet but not silent, and XVOL's MAX* at 119 of 127. One click down from MIN* gives MIN; turn MAX* up until it stays at MAX.
- MIN* on both sides plays between the ends with the module. Without it the track is almost silent over the whole fader, as with MIN on both sides on stock.
- XVOL's MAX* is not 126 because stock leaves 126 there itself: one click down from no lock, shown as MAX. The module stores 127 instead for that click.
- The track's own XVOL is never written. It must stay 127, or the unit refuses the bank.
- A muted scene counts as no lock, as on stock. The picture shows the scenes as they are set, so it still draws a muted scene's cut.
- The picture draws the silent part wider than it is: the real cut is the last position or two of the fader.
- The picture shows while the scene you hold has a lock of its own on that volume. Without one you see stock's own knob or level, also when the other scene has a star.
- An LFO aimed at XVOL (PMTR AMP, F) is added after the scenes, so it can open a PRE cut at the end of the fader. It does the same to plain MIN on stock. Cut with LEVEL instead, or aim the LFO elsewhere.
- The unit reads the crossfader as 128 positions, 0 (B) to 127 (A). The A end starts at 127 and is left at 125. The B end starts at 2 and is left at 4: the fader of the MKII this was tried on rests at 1 or 2, never 0. The one position between start and leave keeps a wavering reading from reopening the track.
- The inputs AB and CD keep stock's MIN and MAX.
- Beside [DJ Xfade](https://github.com/repeat98/modwerk/pull/2908), a draft: that one fades groups of tracks picked on a settings page, this one works per scene and track. Their stock sites differ. They have not been run together.

### Changes to stock flows

Turning past MIN or MAX with a scene held does nothing on stock; here the fourth click sets a star. One click down from no lock on XVOL stores 127 where stock stores 126; both show MAX. With no star in the playing Part, the crossfader's blend is stock's.

## Tests and measurements

On one MKII with a development twin of base 0.8.13 loaded into RAM (except the opening without the module), and in `ot_emu`. The test procedure, the soaks and the cost with stars were run on 0.3.0; listening, recorders and CUE on 0.2.3 and 0.2.2. 0.3.0 adds only the picture: the code for the audio frame, the gestures and the text is 0.2.3's, instruction for instruction. [TESTING.md](TESTING.md) has every run and what is still untested.

- The test procedure passed on the unit, and so did two two-minute soaks with a star on all eight tracks: 4,701 readings of the levels with the fader standing still in the second, all as set.
- Cost on the unit: nothing while no star is set; 2.0 points of the frame interrupt and 1.1 of the CPU meter with PRE and POST stars on all eight tracks, the same as 0.2.3 measured beside it. With parameter locks and an LFO on each of them as well 0.2.3 read 2.1 and 1.3.
- Worst case: at most 677 instructions in one audio frame, priced at 10,832 of the frame's 96,505 cycles; the dearest one measured in the emulator took 531.
- The picture: drawn only when the box is, at most 1,099 instructions (485 on 0.2.3). On the unit the CPU meter showed no difference.
- Memory: 1,900 bytes of code and data. Nothing new in the project file.
- Saved, power cycled and opened without the module on the unit's released base 0.8.13 (0.2.2): the stars came back unchanged and faded; with the module loaded again they cut.
- Heard by its owner: clean cuts at both ends, PRE with tails ringing out, POST with tails cut.

## Authorship and licences

Idea and listening by jonathanwardle1992-beep; code and tests written with Claude Code. MIT, see [LICENSE](LICENSE). Stock addresses only: no Elektron firmware, extracted routines or tables are included.

## Screens and audio

Captured in the emulator from the running package on 31 December 2026 (media/capture.json). There is no audio preview.

![AMP page with SCENE B held: XVOL's box reads MIN, its knob tilted to the left.](media/xvol-min.png)

On the AMP page, hold SCENE B and turn encoder F down to MIN. So far this is stock: the crossfader fades.

![AMP page with SCENE B held: XVOL's box reads MIN with a star, under a line that is high from the left and drops at the right end.](media/xvol-min-star.png)

Four clicks further down is MIN*. The knob gives way to the picture: the track plays at full level and is cut at the B end, on the right. One click up is MIN again.

![AMP page with SCENE A held: XVOL's box reads MAX with a star, under the same line, dropping at the right end.](media/xvol-max-star.png)

Hold SCENE A and turn up past MAX the same way for MAX*. Both scenes show the same picture, and one star on either side is enough for a cut.

![AMP page with SCENE A held: XVOL's box reads MIN with a star, under a line that is low at both ends and high in between.](media/xvol-both-ends.png)

MIN* on both sides: silent at both ends, full in between.

![Track 2 with SCENE B held: the XLV box reads MIN across the top, a star under it and the line below, dropping at the right end.](media/xlv-min-star.png)

Turn LEVEL instead of encoder F to cut after the effects: delay and reverb tails stop with the track.

## Develop

- Check it: `python3 -B verify.py`, then `npm run module:doctor -- xfader-cut`.
- Hear it: `npm run module:dev -- xfader-cut` tries it on your unit over USB.
