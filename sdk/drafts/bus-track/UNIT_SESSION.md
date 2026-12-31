# First session on the Octatrack

For the developer's MKII, once the base can carry BUS. About 30 minutes. Until then none of this can run.

## Before you start

- Work in a copy of a project, on an empty bank. Keep a backup of the card.
- Turn the volume down: BUS can add up to 12 dB a track.
- Put a sound you know well on T1 to T6: a kick on T1, a sustained sound on T5. Leave T7 without trigs.
- The agent installs the build, and only after you say yes. It watches for crashes and measures the load while you listen.

## The steps

| # | Do | You should hear or see |
| --- | --- | --- |
| 1 | T7: FUNC+SRC, choose BUS, YES. Press PLAY | no change in sound: all sends start at 0 |
| 2 | T7, AMP: turn A to 64 | T1 comes in through T7 as well. AMP shows T1 to T6 |
| 3 | T1's LEVEL to 0, then back | at 0 you still hear T1, now only through T7, at the same loudness as before |
| 4 | Put a strong filter on T1's FX1 | the filtered sound arrives on T7: the send is after the effects. Do the same on T5 |
| 5 | A to F at 64, sources' LEVEL at 0. COMPRESSOR on T7's FX1 | the whole group pumps together. Its MIX knob blends without a hollow sound |
| 6 | DARK REV on T7's FX2, MIX up. Mute T1 with FUNC+T1 | T1 stops feeding the reverb, the tail rings out |
| 7 | Mute T7, unmute it. Solo T7 | muted: the bus is silent. Soloed: only the bus |
| 8 | STOP, wait, PLAY. Do it five times | all six sends are still there each time, above all T2 and T3 |
| 9 | Lock a send on one step. Set a send in a scene and move the crossfader | the throw is on that step only. The send follows the fader |
| 10 | Change Part and back, change pattern and back | the bus comes back each time |
| 11 | Save the project, switch off and on | BUS and all six sends are back, T6 included |
| 12 | Change a send, wait five seconds, switch off without saving, switch on | the changed send is back |
| 13 | T7: choose FLEX again | T7's own AMP values are back |

## Listen for

- Clicks when you mute, unmute or turn a send quickly.
- Crackle or dropouts, first with reverbs on several tracks. This is what the emulator cannot tell us.
- Dry and bus together: does the hollow sound, strongest around 690 Hz, bother you in music?
- Noise or a hum from T7 with every send at 0.

## The agent measures meanwhile

DSP load on both chips, skipped frames, the price at rest and in use, and T7 against the six tracks recorded over USB.
