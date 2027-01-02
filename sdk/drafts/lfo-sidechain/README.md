# LFO Sidechain

Another track's trigs start an LFO. Put a kick on track 1, set an LFO on a track 2 bass to TR1, and every kick moves the bass's filter, volume or any other LFO destination for one cycle.

**Experimental draft.** Tested in the emulator. Another developer also played it on an MKII: TR1 moved another track's volume on every kick, also with the kick muted ([#3319](https://github.com/repeat98/modwerk/pull/3319#issuecomment-8294396565)). TR2 to TR8 have not been played on a unit. On today's Modwerk base the new values do not survive a power cycle (see Limits).

## Tutorial

1. On the track whose LFO should move, hold **[FUNC]** and press **[LFO]** to open LFO SETUP. Pick LFO 1, 2 or 3 with **[UP]** and **[DOWN]**.
2. Turn **D** (TRIG) past SYNC HALF to **TR1** to **TR8**, the track whose trigs start this LFO.
3. Pick the destination with PMTR and set DEP. WAVE, MULT and SPD shape the cycle.

## What starts it

| On the source track | Starts the LFO |
|---|---|
| A sample trig, also on a THRU track, or a trig played by hand | yes |
| A trig whose condition fails | no |
| Micro timing | at the shifted time |
| A trig count above 1 | once for each repeat |
| A trigless trig | only once the track has played a sample trig since PLAY |
| A trigless lock | no |
| A muted track, or one silenced by another track's solo | yes, it keeps firing |

A new hit restarts the cycle. Between hits the LFO rests at the end of its cycle, as stock's ONE does.

After a pattern or bank change, stock gives a track its new Part's LFO settings at that track's own first trig, so a new TR1 to TR8 counts from there. That trig may be on the same step as the source's hit.

## Changes to stock

- **TRIG on an audio track's LFO SETUP** has eight more values after SYNC HALF. Stock's eight modes keep their place and behaviour. A musician who never turns past SYNC HALF sees no difference. A separate page was considered; TRIG is where the choice belongs.
- MIDI track LFOs are unchanged.

## Stored values

TRIG is stored where stock stores it, in the Part: 0 to 7 are stock's modes, 8 to 15 TR1 to TR8. 16 to 47 are reserved for a planned audio source with four sensitivities (AU1 to AU8), so saved projects never change meaning. Values above 51 are never used: without the module, stock can write outside the LFO's own memory for some of them.

## Limits

- **Power cycle:** the base checks the banks before modules are back and turns TR1 to TR8 into SYNC HALF. A SAVE afterwards keeps that. The base fix is proposed in [#3309](https://github.com/repeat98/modwerk/pull/3309) and is needed before release ([#3306](https://github.com/repeat98/modwerk/issues/3306) is the same problem in Slow LFO).
- **More than 64 TR values in one bank** (its working and saved Parts count separately, up to 192): on today's base, with or without the module installed, the next power-up refuses that bank and every Part comes up empty and silent. On the official OS without a base, one TR value is enough. Switch off and on again before you change or save anything and the bank is back, with SYNC HALF in place of TR; PROJECT > RELOAD also brings back what you last saved. Before you remove the module or go back to the official OS, set those LFOs to one of stock's modes in the Part and its saved copy.
- **Without the module** TR1 to TR8 become SYNC HALF when a project loads. If the module is removed while a project is open, those LFOs run differently until TRIG is turned or the project is reloaded.

## Cost

While no audio LFO in the project uses TR1 to TR8, the LFO code is stock's own. On another developer's MKII it added nothing measurable then, and about 0.4 points of the frame interrupt with one LFO on TR1. More LFOs on TR have not been measured.
