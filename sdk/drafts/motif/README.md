# Motif

0.1.3-experimental · Octatrack MIDI tracks · @repeat98

## Overview

Turn a few notes into an editable MIDI phrase. Start with a bass line, change the route through its pitches, then let later repeats answer the first. Motif writes directly into the current pattern. The Octatrack plays it, including tempo changes, swing, track speed, scale, length, conditions and note-offs.

## Usage

1. **Start on a spare MIDI track and pattern.** Double-tap SRC in MIDI mode. In MIDI NOTE SETUP, set CHAN to the channel of the synth you want to play. Double-tapping the current TRACK also opens this list.
2. Use UP/DOWN to highlight **MOTIF** on the left. Press YES to confirm both the generator and the stock setup, then NO to close. The list opens on the current choice. Leaving the cursor there and confirming a channel edit keeps the generator.
3. A blank track gets its first phrase immediately. On a populated track the notes stay in place. Switching generators still resets the arpeggiator.
4. Press PLAY. Try SRC for the melody and rhythm. Press AMP for feel and repeats. **Double-tap AMP** to go straight to movement, or press FUNC+AMP while on AMP. NO returns from movement to AMP. YES on a Motif page advances the seed.
5. For a hand edit, enter grid recording and hold a trig to see stock locks. Release the trig to see the changed phrase.
6. To keep the notes and leave Motif, double-tap SRC, highlight ARP and press YES. This resets the generator settings for that MIDI track in this Part. It does not undo the notes you wrote.

## Replacing notes

**REPLACE NOTES?** appears on the first edit that would replace an existing phrase. It shows the track and the proposed change, for example **T1 DENS 10**. The six cells still show your current settings.

- Turn the same encoder to refine the value. Turn it back to the original value to cancel. A different encoder proposes its own edit.
- **YES** applies just the change shown. If you started by pressing YES, the proposal is the next seed. Confirming advances it once.
- **NO** cancels. On the movement page, press NO again to return to AMP. Changing pages or tracks also cancels.

Keep turning for immediate changes while the track matches the last phrase Motif wrote. Editing a note, its velocity, length, timing or condition by hand brings the question back. Extending a pattern can also bring it back. For example, the Octatrack may fill the added steps with copies of your first 16 steps. Motif asks before replacing those copies.

Motif remembers one write per MIDI track in RAM. Reassigning Motif, reloading the module or writing to another pattern on that track means an existing phrase needs confirmation again.

Generation replaces note trigs, NOTE, VEL and LEN locks within the active length, plus timing and conditions on old and new notes. Swing, unrelated locks and steps beyond that length stay in place. The first generation after assignment sets the track NOTE to the chosen root in its octave and turns NOT2–4 off. Those defaults belong to the Part. Copy the pattern first if you want to keep both versions.

## Reading the display

The middle of the six encoder cells shows 16 steps of the current MIDI track. Higher dots mean higher notes. Taller bars beneath them mean stronger velocities. Each group of four corresponds to four trig keys. The underline follows playback. While stopped, enter grid recording and press PAGE to inspect the next 16 steps. With more than 16 steps, the solid section of the top rule identifies the visible page. The view reads the actual trigs, including hand edits. It shows the first pitch only, within an octave either side of C, and four velocity levels. Hold a trig for exact values. It shows programmed hits even when a probability condition skips one.

## Quick tutorial

- **Call and response.** On a 16-step track choose ACID, DENS 9 and MIN. On AMP set RPT to 8. The same eight steps play twice. Press FUNC+AMP, leave PATH on ROW and turn VAR up to 96. Listen to the second half change while the first stays put.
- **Change the melody over a beat.** Try RISE, DENS 16 and PENT with RPT 16. Turn PATH from ROW to SNAK, then SPIR. The rhythm stays fixed as you move through the same pitch grid. Set ROT to 3 to shift the whole phrase.
- **Five against sixteen.** Set TYPE to EUCL, DENS to 5 and RPT to 16. Set PROB to 75% and HUMN to 2. Off-beat hits can drop out. Set both to OFF or zero for exact repeats.

## Controls

Each row runs from encoder A to F. +/− ranges refer to the displayed value.

| Page | A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- | --- |
| SRC | TYPE | DENS | ROOT | SCAL | OCT | SEED |
| AMP | VEL | ACNT | GATE | SPAN | OFST | RPT |
| FUNC+AMP | ROT | DIR | PROB | HUMN | PATH | VAR |

- **TYPE** starts at ACID. BASS anchors the beat. ACID mixes short and long notes with a walk and jumps. DUB stresses offbeats. FUNK adds pickups. CLAV and BRK favour syncopated rhythms. EUCL spaces the hits evenly. ARP cycles four scale degrees. RISE and FALL run through the selected range. WALK takes small steps. VECT favours the root and fifth. PEND bounces between the edges. LEAP alternates high and low. SPCE plays longer notes. DICE scatters pitches and hits.
- **DENS** 0–16, default 9. The note count rounds to the nearest fraction of the motif length. Zero clears notes. Increasing DENS adds hits to the same rhythm except in EUCL, which respaces them.
- **ROOT** C–B, default C. **SCAL** starts in MIN. Choose chromatic, minor, major, Dorian, minor or major pentatonic, Phrygian, Lydian, Mixolydian, harmonic minor, blues, whole tone or diminished.
- **OCT** selects one of ten registers and shows the track NOTE with ROOT. It inherits the track octave. Pitches below MIDI zero fold up one octave. **SEED** 0–127 starts at the track number. Restore the same seed and settings at the same length for the same written phrase.
- **VEL** 0–127 and **GATE** 0–126 start at the track VEL and LEN. These set peak velocity and length. Velocity zero is silent. **ACNT** 0–127, default 64, softens weaker notes.
- **SPAN** 0–12, default 12, sets the distance either side of **OFST** (−12 to +12, default 0). The window stays within an octave either side of C. If no scale tone fits, the nearest one plays.
- **RPT** OFF or 1–64 steps. OFF uses the whole track. A shorter motif repeats to fill the track, including a partial repeat at the end.
- **ROT** 0–63 shifts right, default 0. **DIR** FWD or REV reads the phrase forwards or backwards before rotation.
- **PROB** OFF, then 99% down to 1%. It writes probability conditions between the four-step beats. **HUMN** 0–23 sets the maximum early or late movement in 1/24 steps. Both start off. Timing offsets depend on seed and step. Stock rolls probability at playback. A step shifted before the start can be silent on the first pass. Leave HUMN at zero for a firm first hit.
- **PATH** reads each group of 16 pitches as a four-by-four grid. ROW is the default. Try snake rows, columns, weaving columns, spiral, diagonals, outside in, skipping by five or seeded shuffle. Short blocks skip missing cells.
- **VAR** 0–127, default 0. Turn it up for more answers and wider intervals. The first motif stays intact. With no repeat, the first four steps stay intact. These variations are written once and repeat each loop.

## Compatibility and limitations

Motif runs alone on the Modwerk USB base. It contributes one row to the shared MIDI generator list. Only a selected track gets the SRC and AMP pages. Stock LFO, FX1 and FX2 remain available. Motif adds no parameter-lock, scene or LFO destinations. Stock applies its modulation and locks when playing the written steps. Settings belong to each MIDI track in the Part. Only the current pattern is written. Removing the package leaves ordinary MIDI notes and stock pages.

No incoming MIDI is consumed or echoed. Notes, CC, aftertouch, pitch bend, program and bank changes, SysEx, clock and transport follow stock routing. The generator sends no messages itself and has no MIDI queue, feedback path, independent clock or playback latency. Each edit writes at most 64 single-note steps on one track. Locks added by hand can still play chords. Channels, ports, running status, polyphony and note-offs stay with the native sequencer.

## Tests and measurements

See [TESTING.md](TESTING.md) for what has run on this build. The draft is outside the public library.

## Authorship and licences

Jannik Aßfalg and the Octamod contributors. Adapted from the original MIDI work in [VECTOR 0.3.0 at e531e71d](https://github.com/repeat98/modwerk/tree/e531e71d8300465d8a8c60b4aa57ae3e00c96c14/sdk/octabam/modules/vector), with native integration seams from Sam Banks. Iftah's Sting 2 inspired the original generator. The melodic paths and responses are original implementations. The 16-step display follows Jannik Aßfalg’s Dub Johnson design. The [Grain](../../octatrack/modules/grain/grain_machine.c) display research and [Arp Key Locks](../../octatrack/modules/arp-key-locks/TESTING.md) playhead measurements informed this independent implementation. The first-edit question follows [SEQ](../../octatrack/modules/seq/README.md) by @ilia-murzinov. See [LICENSE](LICENSE).

## Screens and audio

The receiving instrument makes the sound. Set its receive channel to CHAN in MIDI NOTE SETUP. The stock footer still says MIDI NOTE or MIDI ARPEGGIATOR. Check the six labels above it to see which controls are active.

| Double SRC | SRC | Hold a trig |
| --- | --- | --- |
| ![Set channel and select MOTIF](media/ot-setup.png) | ![Pitch and velocity](media/ot-src.png) | ![Change C3 to E3](media/ot-lock.png) |

| First edit | NO | YES |
| --- | --- | --- |
| ![Propose density 10](media/ot-confirm.png) | ![Keep nine notes and the E3](media/ot-cancel.png) | ![Write ten notes with seed 1](media/ot-applied.png) |

| AMP | Movement | Playing |
| --- | --- | --- |
| ![Set velocity, gate and repeats](media/ot-amp.png) | ![Vary later repeats](media/ot-movement.png) | ![Playing the second page](media/ot-playing.png) |

[MKII capture details](media/capture.json) · [Display rights](media/LICENSE.md)

## Develop

From the repository root, run `python3 -B sdk/drafts/motif/prepare.py` after changing the C source. Run `python3 -B sdk/drafts/motif/verify.py` to check the ColdFire output and host tests. Use `npm run module:doctor -- --draft motif` and `npm run module:dev -- motif --build-only` for the private USB package.
