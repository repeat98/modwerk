# Phaser Lite

A send effect for the Analog Rytm MKII, for the Modwerk base: a small phaser with four knobs, a 2/4-pole switch, a width knob and a send into the reverb. Version 0.3.0-experimental.

## Overview

PHASER LT is one effect in the Modwerk base's send-effect list. It is one chain of first-order all-pass stages, 2 or 4 (the 4POLE switch), whose centre FREQ a sine LFO sweeps (RATE, DEPTH), with RES feeding the output back. The send and the chain's output are mixed half and half, which digs the notches: one notch with 2 poles, two with 4. WIDTH spreads the two sides, and REV sends the phased sound into the Rytm's reverb, as the DELAY page's REV does. It runs at 24 kHz and costs about 35 % less than PHASER at its default STG 4, about 5 % less with REV up (see TESTING.md).

## Controls

The SEND FX page while PHASER LT is chosen: four knobs on the top row, the switch, WIDTH and REV below the first three.

| Knob | Label | Default | What it does |
| --- | --- | --- | --- |
| A | FREQ | 80 (about 1 kHz) | Centre frequency of the stages, 20 Hz to 10 kHz. |
| B | RES | 64 | Resonance: the output fed back, 0 to 0.85. |
| C | RATE | 50 | Sine LFO speed, 0.01 to 5 Hz. |
| D | DEPTH | 80 | Sweep range around FREQ, up to 4 octaves either way. |
| E | 4POLE | ON | ON: 4 stages, two notches. OFF: 2 stages, one notch. Switching fades over 2.7 ms. |
| F | WIDTH | 0 (MONO) | The right side's phaser part, from the left's (0, MONO) to its opposite (127, INV): there the right has peaks where the left has notches. Summed to mono, the phasing fades as WIDTH rises and is gone at 127; near 64 the right side is almost dry. |
| G | REV | 0 | Sends the phased sound (dry and wet, as you hear it) into the Rytm's reverb, as the DELAY page's REV does. 0 is off; 127 sends it at half the level of the tracks' own sends, and 90 about 6 dB below that. The reverb's own page (REVERB on the FX track) sets how it sounds. |
| H | | | Not used. |

Hold FUNC and turn E for the return level LEV, as on every send effect.

## Usage

- Send a hi-hat and a snare a little, and leave the kick dry.
- With 4POLE OFF and RES up, the single notch sweeps like a small vintage pedal; with 4POLE ON, the sweep is deeper.
- Keep WIDTH low if the Rytm may be heard in mono (a mono PA or speaker); raise it for width on headphones and stereo systems.
- Lock FREQ or 4POLE on a few steps of the FX track for movement in time with the pattern.
- Turn REV up to put the sweep into a room: the reverb tail then phases with it. Lock REV on a step for a single washed-out hit.

### Quick tutorial

1. Install the module with the Modwerk base; the base carries the send bus, its pages and the effect list.
2. On a sound track, press AMP twice to open SEND and turn A to send the track.
3. Select the FX track and press DELAY twice to open SEND FX; hold FUNC and turn A to choose PHASER LT.
4. Turn A to D to shape it, E for 4 or 2 poles, F for the width and G to send it into the reverb; hold FUNC and turn E for the return level LEV, and hold FUNC to read the CPU.

## How it works

The module is one record in the base's send-effect list (`mw_fx`, `modwerk/fx.h`): its id (5), its name, its seven controls, and three functions (`reset`, `render`, and `text`, which shows 4P or 2P while E turns, and MONO or INV at WIDTH's ends). The base calls `render` once per 24 kHz block of 16 samples. Once a block it reads the sine LFO (a quarter-wave table of 65 points, read between them), and works out the coefficient's target and step, the feedback and the right side's wet gain. Each sample then runs the 2 or 4 stages unrolled, with their state in registers.

The stages are PHASER's arithmetic (its coefficient table, at a quarter of the level, one multiply a stage), with three changes:

- Each stage's difference is held within the largest value that the block's largest coefficient can multiply in 32 bits: one divide a block, one unsigned test a stage. With sends near full scale, PHASER's product passes 32 bits and wraps, which is heard as a crack.
- The stages' products round towards zero, so the chain falls to silence when the send stops. Rounded down, as in PHASER, a stage can hold a value of up to about −38 dBFS, a DC step that the base's reset after 2 s of idle clicks off.
- When 4POLE changes, all four stages run for 64 samples while the output fades from one to the other.

REV uses the base's delay and reverb sends' hook (`ev_fx_sends`, `modwerk/fx-sends.h`), which runs once a block before stock's delay and reverb. `render` keeps its return, dry and wet together, since the phasing is in their sum; the handler `phaser_lite_rev` adds it to the reverb's send in the block after, brought up to 48 kHz linearly, REV's gain (squared, as stock's levels are) stepped across the block, each word saturating as stock's send mixer saturates them. The base renders two blocks at once every other block, so the kept returns are a queue of two, and the reverb hears PHASER LT about 1.3 ms late. With REV at 0, or another effect chosen, nothing is kept or added.

## Changes to stock flows

With REV above 0, PHASER LT's return is added to what the tracks send to the reverb, before stock's reverb reads it. The delay is not touched, and with REV at 0 the reverb's input is stock's.

## Compatibility and limitations

- Needs the Modwerk Analog Rytm MKII base with the send bus (the FX list mw_fx).
- One send effect plays at a time: the one chosen on SEND FX.
- WIDTH trades mono for width: summed to mono, its phasing fades as it rises.
- REV keeps the Rytm's reverb running whenever PHASER LT plays. The base rests the reverb while nothing reaches it, so in a project whose tracks do not send to the reverb, turning REV up adds the reverb's own CPU (not measured yet; see TESTING.md). It adds to the reverb's input after any other module that does (Improved FX Routing's IFX), each word saturating, so both are heard.
- The page's drawings are the base's: 4POLE uses its switch, drawn ON or OFF, and WIDTH its two circles.
- The base's send bus costs CPU of its own whichever effect runs: the reading on SEND FX falls by the effect's share only (see TESTING.md).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Screens and audio

Screenshots are rytm-emu captures of build PL02 ([media/capture.json](media/capture.json)). No audio preview yet.

![SEND on a sound track](media/send-page.png) ![SEND FX with PHASER LT](media/send-fx-phaser-lite.png)
![4POLE turned off](media/send-fx-2-poles.png) ![REV turned up](media/send-fx-rev.png)

## Authorship and licences

Derived from PHASER by stigmagit (its all-pass table and stage arithmetic), under GPL-3.0-or-later ([LICENSE](LICENSE)).
