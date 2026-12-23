# Improved Readouts

Octatrack MKII, OS 1.40C. It gives the envelopes a fine short end, and shows times in ms and frequencies in Hz.

## Overview

- **Finer envelopes.** The AMP's ATK and REL and the FILTER's ATK and DEC get new times: 37 knob positions up to 5 ms on
  the AMP, where stock has 3, and 10 s at the top instead of two minutes.
- **Real units.** These knobs show what they do instead of 0-127.

**Your projects will sound different.** A knob keeps its position, and the position now means another time
([what changes](#changes-to-stock-flows)). One setting [puts stock's times back](#stocks-times-back).

## Controls

The module works on stock's own pages. Its one setting is ENVELOPE TIMES in PROJ > MODWERK > SETTINGS.

| Page | Knobs | Reads |
| --- | --- | --- |
| AMP | ATK, REL | time |
| AMP | HOLD | stock's steps with SYNC on in AMP SETUP, time with SYNC off |
| FILTER (FX1, FX2) | ATK, DEC | time |
| FILTER | BASE, WDTH | the two ends of the band, in Hz |
| EQUALIZER | FRQ1, FRQ2 | frequency |
| DJ EQUALIZER | LS F, HS F | the frequencies where LOW meets MID and MID meets HI |

Times read `0.4m`, `18m`, `747m` (milliseconds), then `1.25s`. Frequencies read `38`, `398`, then `1.58k`. The text
shows when stock's does: while you turn the knob, and on a locked value (a held trig, a held scene key). Turning BASE
or WDTH shows both ends of the band.

### The envelope times

| Knob | AMP ATK, REL | a click | | Knob | FILTER ATK, DEC | a click |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | instant | | | 0 | instant | |
| 1-27 | 0.4 - 3 ms | 0.1 ms | | 1-14 | 0.36 - 5.1 ms | 0.36 ms |
| 28-37 | 3.2 - 5 ms | 0.2 ms | | | | |
| 38-47 | 5.5 - 10 ms | 0.5 ms | | 15-24 | 5.5 - 10 ms | 0.5 ms |
| 48-57 | 11 - 20 ms | 1 ms | | 25-34 | 11 - 20 ms | 1 ms |
| 58-62 | 22 - 30 ms | 2 ms | | 35-39 | 22 - 30 ms | 2 ms |
| 63-127 | 33 ms - 10 s (REL 9.1 s, at 126) | 9 % | | 40-127 | 32 ms - 10 s | 7 % |

- The FILTER's envelope moves once every 0.36 ms, so it has fewer times at the short end: a finer click
  would play the same thing twice.
- **AMP REL at 127 never ends** (`INF`), as in stock.
- **AMP, SYNC on** (AMP SETUP): the times follow the tempo as in stock. The table is for 120 BPM; at 60
  BPM they are twice as long, and the text says so. With SYNC off they are fixed.
- **The FILTER's times are fixed.** Stock always stretched them with the tempo.
- Parameter locks, scenes, the crossfader and LFOs work on these knobs as before.
- **A track with a module's effect on FX1 or FX2 starts at 4.1 ms** (AMP REL at 2.1 ms). Its shorter positions all play, and
  read, that. An effect that follows the tempo finds it where the shorter times need another number, so such a track keeps
  the tempo. The limit is for 120 BPM: with the AMP's SYNC on, and for the FILTER always, it is 8.1 ms at 60 BPM and
  2.0 ms at 240. Stock's own effects don't have it, nor does Sidechain Compressor, which has no use for the tempo.

### Stock's times back

PROJ > MODWERK > SETTINGS > **ENVELOPE TIMES**:

- **FINE**: the times above. A new install starts here.
- **STOCK**: every envelope plays stock's times again, exactly, the FILTER's by the tempo. The knobs still read in ms and s, now
  stock's: ATK 64 is 707 ms at 120 BPM.

It holds for the whole instrument and every project, stays through a power cycle, and can be changed while playing.

### What the numbers mean

- **ATK, HOLD and the FILTER's DEC** are the whole length. **REL** is the time until the sound is 60 dB
  down, which is a little over half of the ramp: the last part is far below hearing. A track's own speed
  (2x, 1/2x) changes none of them.
- **BASE** is the high-pass end, **WDTH** the low-pass end (BASE + WDTH). `OPEN`: nothing is cut
  at the top. Both are where the resonance sounds, within about 1 %. With Q at 0 the filter is
  gentle, and its -3 dB points lie about 1.6 times inside the band's ends.
- **EQUALIZER** in its peak type (PRM) boosts or cuts most at the frequency shown. In the shelf types it is
  where the shelf comes within 3 dB of its full gain.
- **DJ EQUALIZER** LS F and HS F are the crossovers: both bands are 3 dB down there.

## Usage

Install it and turn the knobs you already use. For a tight, clickless start, set the AMP's ATK between 0.4 and 2 ms; for
a softer one, 5 to 15 ms. A FILTER with DPTH up and a DEC of 20 to 60 ms makes a pluck.

### Quick tutorial

1. Put a drum loop or a long sample on an audio track, place a few trigs and press PLAY.
2. Open the AMP page and turn ATK up from 0, one click at a time: at 120 BPM it reads 0.4m, 0.5m, 0.6m. Hear the click at the start go soft.
3. Turn HOLD down, then REL up from 0, to shorten the notes and give them a tail.
4. Put a FILTER on FX1. Turn WDTH down until the text shows about 400, turn DPTH up, and set DEC to about 40m: each trig now opens the filter for a moment.
5. To get back, set ATK to 0, HOLD to 127 and REL to 127 (INF), DPTH to its middle and WDTH to 127. For stock's times on every track, choose STOCK under PROJ > MODWERK > SETTINGS > ENVELOPE TIMES.

## Changes to stock flows

- **AMP ATK and REL and FILTER ATK and DEC play other times at the same knob position**, in every project, for everyone who
  installs the module. AMP ATK 64 was 0.7 s and is 36 ms, REL 64 was 0.4 s and is 36 ms, the FILTER's DEC 64 was 0.7 s and
  is 156 ms. Why: a finer short end is what the module is for, and the knobs have 128 positions. To turn it off, set
  ENVELOPE TIMES to [STOCK](#stocks-times-back). Nothing is written to a project. Locks, scenes, the crossfader, LFOs and MIDI
  CCs still work in 0-127.
- **The FILTER's envelope no longer follows the tempo**, so its times can be read in ms. The AMP's still does with SYNC on in
  AMP SETUP, stock's own switch. STOCK brings this back too.
- **The knobs above read in ms, s, Hz and kHz.** Stock showed the raw value, and HOLD in steps.
- **Turning BASE raises WDTH's dial and text too**, and the other way round. Stock raises only the turned knob.

## Compatibility and limitations

- OS 1.40C, MKII. It was not tried on an MKI.
- Machines that shape their notes themselves (FM SYNTH, POLY8) keep their own envelope times, which are stock's: on
  their tracks the AMP page's times are not what their notes play.
- On a track whose REL is over 5 s, a FILTER stage that starts 93 ms or more into a note, or after its HOLD, can't be
  shorter than 0.7 ms (3 ms at 30 BPM with the AMP's SYNC on). A track with a module's effect has its own limit
  ([above](#the-envelope-times)) and not this one.
- The module needs a Modwerk base that has PROJ > MODWERK > SETTINGS (November 2026 or later).
- STOP fades a track out as in stock, in 14 ms at most, whatever its REL.
- With the FILTER's DPTH at 0 on a track whose ATK is 0 and whose REL is 0 or `INF`, the FILTER's envelope runs at stock's
  times. You hear nothing of it, unless a scene or an LFO moves DPTH off 0 in the middle of a note: the sweep then starts
  from where stock's longer time has it. The next note is right.
- While no track uses these envelope times, the module only looks at the tracks when a note starts and every 12 ms. A
  value that a knob, a scene, a slide, an LFO or a trigless lock first brings up can then come that much later; one locked on a
  trig is there from the note's start.
- At STOCK the module takes its call out of the frame interrupt altogether. At FINE it does so too, after 10 s, in a project that
  has no use for it: no ATK, no REL from 1 to 126 and no FILTER DPTH on any knob, scene or trig, no lock on another effect's fourth
  knob, and no LFO aimed at one of these. The first such value you turn or lock on the panel brings it back within about 0.2 s, one
  that comes by MIDI, a paste or live recording when it first plays. A note that starts before that has stock's time.
- While the crossfader moves a value, the page shows the set value, as stock does.
- It takes one call in the frame interrupt (0x4000d0e4, stock's last step on the eight track records it sends the DSP), which
  rests as above, and 13
  words in four stock page descriptors (AMP, FILTER, EQUALIZER, DJ EQUALIZER): each knob's text formatter, and the dial drawer
  of BASE and WDTH. Its setting is one row of the base's SETTINGS page.
  The DSP code is stock's. It installs beside every other listed module.

## Tests and measurements

[TESTING.md](TESTING.md) has the runs. On an MKII, attacks, releases and filter decays recorded from MAIN match the text on
the screen, and so do the filter and EQ frequencies. In a project that uses
it, it adds up to 0.8 points of the frame interrupt while no playing track does, and 1.8 with all eight tracks in use. At rest it adds none.

## Authorship and licences

By Nathaniel Pavel (@npp1993). MIT, see [LICENSE](LICENSE). Original code; stock code is referenced by address only. The times
and the way they read follow their Analog Rytm MKII modules Improved AMP and Filter Hz.

## Screens and audio

![The AMP page: ATK reads 0.8m, HOLD 1.375 and REL 2.1m; VOL and BAL show no text.](media/ot-amp-times.png)

The AMP page: ATK 0.8m, REL 2.1m, and HOLD in steps with SYNC on.

![The FX1 FILTER page: BASE reads 72 and WDTH 1.92k.](media/ot-filter-band.png)

The FILTER: a band from 72 Hz to 1.92 kHz.

![The FX1 EQUALIZER page: FRQ1 reads 1.95k and FRQ2 3.75k.](media/ot-eq-frequencies.png)

The EQUALIZER: 1.95 kHz and 3.75 kHz.

![ENVELOPE TIMES under MODWERK > SETTINGS: FINE is chosen, STOCK is the other choice.](media/ot-envelope-times.png)

The setting: FINE, or STOCK for stock's envelope times.

There is no audio preview: the module adds no sound of its own.
