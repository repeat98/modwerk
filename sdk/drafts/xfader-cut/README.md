# Xfader Cut

Version 0.2.2-experimental · by @jonathanwardle1992-beep · a draft: run in an emulator, heard on one MKII; its cost was measured on the version before.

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

Hold SCENE A or B and turn LEVEL, or encoder F on the AMP page. Stock's own box shows the value with its star, and XVOL's knob lies flat: to the left for MIN*, to the right for MAX*.

## Quick tutorial

1. Play two tracks, the first with a delay on it.
2. Select the first track, open the AMP page, hold SCENE B and turn encoder F down to MIN, then four clicks more: MIN*.
3. Select the second track, hold SCENE A and set encoder F to MIN* the same way.
4. Move the crossfader end to end: the two tracks swap at the ends, both play in between, and the delay rings out after its track is cut.
5. Set the same on LEVEL instead, and the delay is cut with the track.
6. To go back, turn one click up: MIN fades again as on stock.

## Compatibility and limitations

- OS 1.40C. Needs a Modwerk base with `ev_in_use`. ColdFire only.
- While no star is set in the bank's four Parts the module rests: its code is out of the audio frame. A star that arrives without the encoders (a paste, a load) takes effect at the next UI tick, some milliseconds later.
- A star is stored in the Part's own scene lock, so it is saved with the project. MIN* is 1. MAX* is 126 in XLV and 119 in XVOL. Without the module they fade like MIN and MAX; an XVOL MAX* is then slightly below full.
- XVOL's MAX* is not 126 because stock leaves 126 there itself: one click down from no lock, shown as MAX. The module stores 127 instead for that click.
- The track's own XVOL is never written. It must stay 127, or the unit refuses the bank.
- A muted scene counts as no lock, as on stock.
- The unit reads the crossfader as 128 positions, 0 (B) to 127 (A). The A end starts at 127 and is left at 125. The B end starts at 2 and is left at 4: the fader of the MKII this was tried on rests at 1 or 2, never 0. The one position between start and leave keeps a wavering reading from reopening the track.
- The inputs AB and CD keep stock's MIN and MAX.
- Beside [DJ Xfade](https://github.com/repeat98/modwerk/pull/2908), also a draft: that one fades groups of tracks picked on a settings page, this one works per scene and track. Their stock sites differ. They have not been run together.

### Changes to stock flows

Turning past MIN or MAX with a scene held does nothing on stock; here the fourth click sets a star. One click down from no lock on XVOL stores 127 where stock stores 126; both show MAX. With no star in the playing Part, the crossfader's blend is stock's.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Idea and listening by jonathanwardle1992-beep; code and tests written with Claude Code. MIT, see [LICENSE](LICENSE). Stock addresses only: no Elektron firmware, extracted routines or tables are included.

## Screens and audio

None yet.

## Develop

- Check it: `python3 -B verify.py`, then `npm run module:doctor -- --draft xfader-cut`.
- Hear it: `npm run module:dev -- xfader-cut` tries it on your unit over USB.
