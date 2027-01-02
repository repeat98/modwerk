# QVerb controls

These controls need the [layout 5 development base](https://github.com/repeat98/modwerk/pull/3036)
and the [QVerb package](../README.md). They have been checked offline. Hardware playback is untested.

For an insert, double-tap FX, select QVERB, press YES and return with NO. For a send, press FUNC + FX, select a send with UP or DOWN, press YES, choose QVERB and press YES. Both use the shared FX list and claim no keys or screens.

| Control | Insert | Send | Starting point | What to listen for |
| --- | --- | --- | --- | --- |
| PROG | B | A | 10 | Choose a program by its original number. Try 15 on a snare, then compare 19. |
| LEN | C | B | 0 | Turn left for a shorter decay or less delay feedback. |
| TIME | D | C | 0 | Move the pre-delay or the delay taps. |
| SPD | F | E | 0 | Change the speed of a sweep. |
| DEP | G | F | 0 | Change how far the sweep moves. |
| MIX | H | Fully wet | 40 on inserts | Turn from dry at 0 to wet at 127. Use track send levels on a send. |

The four middle controls start at their centre (raw 64). Each affects only programs that use that setting. Turning them leaves the tail running. A program change fades the old return down over up to 256 samples, clears the delay memory over 512 samples and fades the new return in over 256. The old tail ends and the first hit during the clear can be lost.
