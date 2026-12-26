# Rec Trigs

An Analog Rytm MKII mod by @bgeorge77. Version 0.7.1-experimental, for OS 1.74 on the Modwerk base (core-ar2 0.7). Machine slot 43, no mod storage. What has been tested where is in [TESTING.md](TESTING.md).

## Overview

REC is a machine whose trigs start the sampler. Put it on a spare track, place trigs, and each one records a new take from the source you pick: the main mix, one voice, the audio inputs or USB. Any other track plays that take from an empty sample slot, also while it is still being recorded. Nothing has to be stopped, trimmed or saved first.

The trigs are ordinary trigs. Conditions, FILL, probability, retrigs, micro timing and mutes decide when a recording starts, and SRC, LEN and SLOT take parameter locks. When a take is worth keeping, the SAMPLING page saves every slot's take at once.

## Controls

REC is at the end of each track's machine list, below DISABLE, with the five bars of the SAMPLING key as its icon. The track itself makes no sound. Its SYNTH page has three knobs:

| Knob | Name | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| A | SRC | the SAMPLING page's list: AUD L+R, AUD L, AUD R, BD to CY/CB, MAIN, USB L, USB R, USB L+R | MAIN | what is recorded |
| B | LEN | 1 to 128 | 16 | the length in sixteenths at the pattern's tempo |
| C | SLOT | 1 to 127 | 127 | the empty project sample slot the take appears in |

A `!` after SLOT's number means the slot holds a sample. It is left alone and nothing is recorded. `WAIT` in its place means a take made by hand is not saved or discarded yet: rec trigs wait for it.

## Usage

One track records, another plays. The REC track needs a trig, the playing track needs its SMP on the same slot.

### Quick tutorial

1. On a spare track press FUNC + SRC, choose REC at the end of the machine list and press YES. Press SRC to see SRC, LEN and SLOT.
2. Put a trig on step 1 of the REC track. With LEN at 16 it records one bar of the main mix, over again each time round.
3. On another track press SMPL, turn SMP to 127 and push the knob to confirm. Put a trig on step 9 and press PLAY: it plays what step 1 has just recorded.
4. To keep the takes, press SAMPLING, then YES. Give a name and press YES again, then save the project.

Step 3 needs the push: stock puts the old sample back when you leave an empty slot without confirming it.

A trig later in the pattern than the rec trig plays the running take. A trig on the rec trig's own step plays the take from the time before.

### More than one take

Each slot keeps its own take. Lock SLOT to 126 on a second rec trig and you have two loops, each played by its own track. A rec trig for another slot ends the take that is running. All slots share the recorder's 33 seconds; when they are used up, the takes that were recorded over are emptied.

Mute the REC track, or give its trigs the FILL condition, to hold on to a take while the pattern plays on. Tapping the REC track's pad also starts a recording. TRK + pad selects the track without one.

### Saving

1. Press SAMPLING. The running take ends and no new one starts while the page is open.
2. Press YES. With takes in two or more slots it asks `SAVE ALL 2 TAKES?`. YES saves each to its own slot. NO goes on as in stock, with one file.
3. Name them. The slot number is added to the name, and the files go to `/recorded` on the +Drive.
4. When it says the takes are saved, save the project.

From then on those slots hold ordinary samples, so rec trigs leave them alone. Choose another empty slot to record again.

## How it works

The voices' part of the audio block ends each track at `0x40120a66`. There a trig on a REC track is noted and kept from the voices. Stock's recorder runs later in the same block (`0x4013f738`); the module starts it there, lends it SRC for the call and stops it at LEN. Each slot gets a place in the recorder's memory and its empty sample table entry points there.

A take is written two blocks (1.3 ms) after it was recorded, so a player on the rec trig's own step stays in front of the recording and doesn't cross it. The value a take starts and ends on is faded out over 256 samples, so there is no click where it is cut. The first UI ticks after power-on clear the recorder's memory, for about a second.

## Changes to stock flows

- **Machine list:** REC is listed after DISABLE.
- **Empty sample slots** a rec trig has recorded to play its take until power-off.
- **SAMPLING page:** YES with nothing left to trim asks the question above when two or more slots have takes. With one take, or a take made by hand, it is stock.
- **Normalizing:** takes of rec trigs keep their level. A take made by hand is normalized as in stock.
- **SMPL WAVEFORM** shows a rec trig's take and its playhead, live while it is recorded. A quiet take is drawn up to 16 times taller.
- **A message,** `REC WAITS FOR SAMPLER`, comes up once when a take made by hand keeps rec trigs from recording, with the keys that end it.

## Compatibility and limitations

OS 1.74 only. It can't be combined with Silent Pad+Trig: both change the same instruction at `0x40120a66`. The module changes ten places in the OS, listed in `build.json`, and claims machine slot 43.

- One recorder: mono, 33 seconds, shared with sampling by hand.
- A take is lost at power-off unless it is saved.
- MAIN records the playing track too, so a loop can build up into noise when the player is loud. Record another source or turn the player down.
- LEN counts sixteenths at the tempo, whatever the track's scale.
- A player tuned slightly down crosses the recording once a loop and can crackle for a moment there.
- FUNC + SAMPLING is stock's DIRECT SAMPLING. During a rec trig's take it ends that take.
- Saving never writes over a file. If the +Drive or the project's sample memory is full it stops and says how many takes it saved; an incomplete file can be left behind.
- With MIDI Engine in the same build REC is listed under MIDI and its icon is not drawn.
- With GRID RECORDING on, holding a trig while you press SAMPLING and then YES leaves PLAY and STOP dead until that trig key is tapped. Stock does the same with a take made by hand.
- What a sound saved with REC does on stock OS, or in a build without this mod, has not been tested.

## Tests and measurements

Memory: 13,108 bytes of the shared mod area. Load: about 450 instructions an audio block on average, of about 134,000, with a rec trig on every step (rytm-emu count). [TESTING.md](TESTING.md) has the tests and what is still open.

## Screens and audio

![The machine list with REC selected, below DISABLE](media/rec-list.png)

![The REC track's SYNTH page: SRC MAIN, LEN and SLOT 127](media/rec-page.png)

![The SAMPLE page of a track that plays slot 127](media/rec-player.png)

![The SAMPLING page asking SAVE ALL 2 TAKES?](media/rec-save.png)

![The SAMPLING page after saving two takes](media/rec-saved.png)

Captured in rytm-emu ([capture record](media/capture.json)). No audio preview yet.

## Authorship and licences

Idea and testing by @bgeorge77. Original work, GPL-3.0-or-later. Stock's message box is used as in Improved Modulation (@npp1993), and the kits are read as in MIDI Engine (@svindler). Addresses of the stock OS are cited, never its bytes. The captures show Elektron's interface: see [media/LICENSE.md](media/LICENSE.md).
