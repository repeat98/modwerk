# Tempo LFO

Version: `0.1.0-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

**LFO SETUP gains two tempo destinations.** Point an audio track's LFO at **TMPO** and it swings the project's tempo setting, the one the TEMPO page shows. Point it at **TSND** and it swings the running tempo while the setting stays as you set it.

**Experimental.** Both ran on an MKII over USB on 6 and 7 December 2026, as a trial on a base with the LFO destination reach fix ([#2751](https://github.com/repeat98/modwerk/pull/2751)), and were kept through a power cycle on the released base 0.8.6 on 9 December 2026. Without that fix the PMTR dial does not reach them (see [Compatibility and limitations](#compatibility-and-limitations)).

![Tempo LFO thumbnail: an LFO feeding the project tempo](presentation/thumbnail.svg)

## Overview

The Octatrack's tempo is set with the TEMPO key and is not an LFO destination. Tempo LFO adds two entries to the PMTR list of LFO SETUP on audio tracks, after stock's own destinations:

- **TMPO** moves the tempo setting itself. The TEMPO page shows it moving, and it stays where the LFO leaves it, so the project saves that tempo. It swings around the tempo it found when it started, or the one you last set by hand.
- **TSND** moves only the tempo the sequencer runs at. The setting on the TEMPO page stays put, and the tempo goes back to it when PMTR is turned away or the module is removed.

At full depth either one swings half the tempo either way (60 to 180 BPM around 120), always within 30 to 300 BPM. Depth, wave, speed, multiplier and trig mode are the stock LFO's, so parameter locks and scenes that move them work as usual.

No effect slot, no page of its own and no key gesture: everything is on the stock LFO pages.

## Controls

| Control | Where | Values | Default |
| --- | --- | --- | --- |
| TSND destination | LFO SETUP (FUNC+LFO), PMTR | after stock's list | not selected |
| TMPO destination | LFO SETUP (FUNC+LFO), PMTR | last entry | not selected |
| Project tempo | TEMPO key, LEVEL | 30–300 BPM | the project's tempo |

## Usage

Use TMPO for tempo drifts, speed-ups and slow-downs that follow a pattern or a scene and that you want to keep. Use TSND for a wobble around a tempo that should not change.

## Quick tutorial

1. Set a tempo you know (for example 120 BPM) and play a pattern with a steady beat.
2. On an audio track press FUNC+LFO for LFO SETUP. Turn knob A (PMTR) to TMPO and choose a slow wave.
3. Press LFO and raise DEP a little: the tempo on the TEMPO page starts to swing. Raise SPD for faster swings.
4. To stop, set DEP to 0 or turn PMTR away. The tempo stays where the LFO left it; set it again with the TEMPO key.
5. For a swing that leaves the setting alone, pick TSND instead of TMPO.

## Compatibility and limitations

- **The dial reaches TMPO and TSND on base 0.8.6 or later**, which carries the LFO reach fix ([#2751](https://github.com/repeat98/modwerk/pull/2751)). On an older base the dial ends one entry after stock's last, which reads `‹A›` and does nothing.
- TMPO leaves the tempo where the LFO stops, and the project saves it. Set it again with the TEMPO key to get the old tempo back.
- TMPO does nothing while the TEMPO page is on PTN (pattern tempo).
- **Without Tempo LFO, an LFO left on TMPO drives DEL SEND** until PMTR is turned back to another destination: a Part saved with an LFO on TMPO and opened without the module did this on an MKII. Turn PMTR back to a stock destination before removing the module. An LFO left on TSND has not been checked that way; turn it back too.
- Turning PMTR away from TSND, or removing the module while TSND holds the tempo off, puts the running tempo back to the tempo you set (heard on an MKII, 10 December 2026).
- When LFOs on several tracks write the tempo, the track that wrote last sets it.
- Audio-track LFOs only. MIDI-track LFOs do not offer TMPO or TSND.
- Track speed, swing and the step order are not touched: other modules do those.
- OS 1.40C, over USB on the Modwerk base.

## Tests and measurements

See [TESTING.md](TESTING.md). Its cost on the unit (`resources.cpuPrice`) is +0 points of the frame interrupt at rest, measured on 7 December 2026 on a base with #2751.

## Authorship and licences

jonathanwardle1992-beep: design, ColdFire code, documentation and thumbnail. MIT, [LICENSE](LICENSE). No Elektron firmware or extracted tables are included.

## Screens and audio

The module makes no sound of its own: it moves the tempo. These screens are from the earlier single-destination build on an MKII, where the entry was called TEMPO.

![LFO SETUP with PMTR on TEMPO (shown as TEMP)](media/ot-setup-pmtr-tempo.png)

![PMTR on TEMPO](media/ot-pmtr-tempo.png)

![The LFO page while an LFO writes TEMPO](media/ot-lfo-page-tempo.png)
