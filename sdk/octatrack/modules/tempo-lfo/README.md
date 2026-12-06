# Tempo LFO

Version: `0.1.0-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

**LFO SETUP gains a TEMPO destination.** Point an audio track's LFO at TEMPO and it moves the project's tempo, anywhere from 30 to 300 BPM, with the LFO's own wave, speed and depth.

**Experimental.** An earlier build of this module moved the tempo with an LFO on an MKII, and was kept over USB through a power cycle (25 November 2026). The package listed here has not yet run its full test on a unit, and on its own it does not yet show TEMPO on the PMTR dial (see [Compatibility and limitations](#compatibility-and-limitations)).

![Tempo LFO thumbnail: an LFO feeding the project tempo](presentation/thumbnail.svg)

## Overview

The Octatrack's tempo is set with the TEMPO key and is not an LFO destination. Tempo LFO adds it to the PMTR list of LFO SETUP on audio tracks, after stock's own destinations. An LFO set to TEMPO writes the project tempo as it moves, the same tempo the TEMPO key sets.

The LFO's full range spans 30 to 300 BPM. Depth, wave, speed, multiplier and trig mode are the stock LFO's, so parameter locks and scenes that move them work as usual.

The TEMPO key still sets the tempo by hand. While an LFO is writing TEMPO, the LFO's value wins.

No effect slot, no page of its own and no key gesture: everything is on the stock LFO pages.

## Controls

| Control | Where | Values | Default |
| --- | --- | --- | --- |
| TEMPO destination | LFO SETUP (FUNC+LFO), PMTR | one more entry after stock's list | not selected |
| Project tempo | TEMPO key, LEVEL | 30–300 BPM | the project's tempo |

## Usage

Use it for tempo drifts, speed-ups and slow-downs that follow a pattern or a scene, without touching the TEMPO key.

## Quick tutorial

1. Set a tempo you know (for example 120 BPM) and play a pattern with a steady beat.
2. On an audio track press FUNC+LFO for LFO SETUP. Turn knob A (PMTR) to TEMPO and choose a slow wave.
3. Press LFO and raise DEP a little: the tempo starts to move. Raise SPD for faster swings.
4. To stop, set DEP to 0 or turn PMTR away from TEMPO, then set the tempo again with the TEMPO key.

## Compatibility and limitations

- **On its own, TEMPO does not show on the PMTR dial yet.** The dial ends one entry after stock's last, which reads `‹A›` and does nothing. This waits on a fix agreed in [#2268](https://github.com/repeat98/modwerk/pull/2268).
- An LFO left on TEMPO stays pointed past stock's list when the module is removed. Turn PMTR back to a stock destination before removing it.
- When LFOs on several tracks write TEMPO, the track that wrote last sets the tempo.
- Audio-track LFOs only. MIDI-track LFOs do not offer TEMPO.
- Track speed, swing and the step order are not touched: other modules do those.
- OS 1.40C, over USB on the Modwerk base.

## Tests and measurements

See [TESTING.md](TESTING.md). It costs nothing while no LFO uses TEMPO (`resources.cpuPrice` 0, measured on a unit on 26 November 2026).

## Authorship and licences

jonathanwardle1992-beep: design, ColdFire code, documentation and thumbnail. MIT, [LICENSE](LICENSE). No Elektron firmware or extracted tables are included.

## Screens and audio

The module makes no sound of its own: it moves the tempo. These screens are from the earlier build on an MKII, where the dial reached TEMPO because other draft destinations were installed beside it.

![LFO SETUP with PMTR on TEMPO (shown as TEMP)](media/ot-setup-pmtr-tempo.png)

![PMTR on TEMPO](media/ot-pmtr-tempo.png)

![The LFO page while an LFO writes TEMPO](media/ot-lfo-page-tempo.png)
