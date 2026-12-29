# Xfader Cut

Version 0.2.0-experimental · by jonathanwardle1992-beep · a local draft.

The crossfader cuts a track instead of fading it. On stock, a scene's volume for a track is MIN or MAX, and the crossfader blends between the two scenes. This adds one step past each: MIN* and MAX*.

## Use

Two volumes can be cut, and each track can use either or both:

| | PRE: AMP XVOL | POST: XLV |
|---|---|---|
| Set it | hold SCENE A or B, turn encoder F on the AMP page | hold SCENE A or B, turn LEVEL |
| Where it cuts | before the track's effects: delay and reverb ring out | after them: tails are cut too |

1. Hold SCENE A and turn up to MAX, then four clicks more: MAX*.
2. Hold SCENE B and turn down to MIN, then four clicks more: MIN*.
3. Move the crossfader. The track plays at full level everywhere, and is silent only at the B end.

Set another track the opposite way (MIN* on A, MAX* on B) and the two swap at the ends; in between both play.

| Side A | Side B | Result |
|---|---|---|
| MAX* | MIN* | silent only at the B end |
| MIN* | MAX* | silent only at the A end |
| no lock | MIN* | silent only at the B end |
| MAX | MIN* | the same: a star on either side means no fade |
| MAX | MIN | stock's fade |

One click back from a star returns to MIN or MAX.

## Details

- A star is stored in the Part's own scene lock, so it is saved with the project. MIN* is 1. MAX* is 126 in XLV and 119 in XVOL. Without the module they fade like MIN and MAX; an XVOL MAX* is then slightly below full.
- XVOL's MAX* is not 126 because stock leaves 126 there itself: one click down from no lock, shown as MAX. The module stores 127 instead for that click.
- The track's own XVOL is never written. It must stay 127, or the unit refuses the bank.
- A muted scene counts as no lock, as on stock.
- The unit reads the crossfader as 128 positions, 0 (B) to 127 (A). The A end starts at 127 and is left at 125. The B end starts at 2 and is left at 4: the fader of the MKII this was tried on comes to rest at 1 or 2, never 0. The one position between start and leave keeps a wavering reading from reopening the track.
- The inputs AB and CD keep stock's MIN and MAX.
- ColdFire only. Needs a base with `ev_audio_frame_prepare`.

## Tested

- POST on one MKII, 29 December 2026 (version 0.1.0): a clean cut, at both ends, every time. With the fader sent to positions 1 and 2, the track level read zero in 18 of 18 readings.
- PRE on the same MKII and day (version 0.2.0), by ear: delay and reverb tails ring out after the cut. Two tracks, each with MIN* on one side and no lock on the other, POST unset. With the fader resting at 127, the amp volume of the track with MIN* on A read zero.
- Not heard: MAX* and MIN* together on one track's XVOL, and PRE and POST stars on one track at once. Those ran in an emulator only.
