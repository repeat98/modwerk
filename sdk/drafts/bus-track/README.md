# Bus Track

Version 0.1.0-experimental · by @FTMusic · a draft: it has made sound only in the emulator, with test hooks, and has not run on a unit.

## Overview

BUS is a machine for T7. T1 to T6 each send a copy of their sound, after their own FX1 and FX2, to it at their own level, and T7's stock FX1 and FX2
process the mix. The six tracks keep playing as normal.

## Controls

On T7's AMP page. Each send goes from 0 (off, the default) through 64 (the track's own level) to 127 (+11.9 dB).

| Knob | Send |
| --- | --- |
| A | T1 |
| B | T2 |
| C | T3 |
| D | T4 |
| E | T5 |
| F | T6 |

## Usage

Select T7, press FUNC+SRC, choose BUS and press YES. Press AMP for the sends. T7's volume is its track LEVEL.

## Quick tutorial

1. Choose BUS on T7 and put a reverb on its FX2.
2. Press AMP and turn A to 64: T1 goes to the reverb.
3. Lock a send on one step, or set it in a scene, for a throw.
4. Choose another machine on T7: its own AMP values come back.

## Compatibility and limitations

- T7 only, OS 1.40C with the Modwerk base.
- Sends after each track's own effects are the goal and come first. They need a part of the Modwerk base that is not
  built yet.
- Nice to have, later: one PRE/POST switch on T7's SRC SETUP page, for all six sends together.
- The sends arrive a little late; 0.7 ms in the mixer as it stands.
- Muting a track, or turning down its LEVEL, does not change its send. Turn the send down as well.
- Step and scene locks on T7's AMP page carry over when you choose or leave BUS. Clear them when you switch.
- Loaded without the module, T7 is a FLEX track with the sends in its AMP values, and T6's send can come back fully open.
- LFO SETUP still shows stock's AMP names for the sends.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original work by @FTMusic, under the MIT licence ([LICENSE](LICENSE)).
