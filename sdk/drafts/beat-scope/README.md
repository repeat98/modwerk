# Beat Scope

## Overview

Watch a kick against the beat, then switch to MAIN to see what the rest
of the mix adds. Beat Scope draws a single waveform on the Octatrack
MKI or MKII. The selected audio track sets the timing for both views.

## Controls

| Encoder | Initial setting | Action |
| --- | --- | --- |
| A · Gain | 0 dB | Scale the display from −36 to +36 dB in 1 dB steps. At −6 dB the trace is about half as tall. |
| B · Offset | 0 px | Move the trace and dotted grid together from −64 to +63 pixels. The ends wrap around. |
| C · Sync | 1/4 | Choose FREE, 1/16, 1/8, 1/4, 1/2, 1, 2 or 4 bars. One bar means 16 track steps. |
| D · Source | TRACK | Turn right for MAIN or left for the selected track. |
| E and F | Inactive | Turning these while the window is open has no effect. |

A and C move one setting per three encoder counts. Each input event moves
at most one setting. Changing direction clears a partial turn.

## Usage

Hold DOWN, tap TEMPO and release DOWN. Read the selected track at the
left, gain and offset in the middle, and sweep length and source at the
right. Press NO or TEMPO to close. TEMPO by itself outside the window
still opens the normal tempo menu.

### Compare a kick with the mix

1. Select an audio track with a regular kick, press PLAY, then hold DOWN and tap TEMPO.
2. Set C to 1/4 and turn D left for TRACK. Look for the kick at the start of each beat.
3. Turn D right for MAIN. Compare the mix against the same grid and lower A if the trace reaches the edges.
4. Press NO to close the scope. Playback continues until you press STOP.

## Compatibility and limitations

- Requires a Modwerk base for OS 1.40C with the shared USB frame hook.
  Choose either Beat Scope or Scope. Both use DOWN + TEMPO.
- TRACK reads the selected audio track after its effects and before its
  level control. MAIN reads the stereo output mix including master processing.
  Both views average left and right. Opposite polarities can cancel.
  The signal paths have different latency. This display does not measure
  sample-accurate phase between sources.
- In sync, the sweep follows track speed, tempo and swing. Steps continue
  across loops. Changing the track, pattern, source or time window clears
  the trace. STOP holds the last trace and PLAY starts a new sweep.
  FREE runs independently of playback and shows about 93 ms.
- The display records the lowest and highest sample per column. There is
  no decay. The settings live in RAM and do not write to the project.
  No FX slot, routing change or audio processing is required. A card build
  uses the platform DRAM reserve.

## Tests and measurements

The current private package is 4,404 bytes with 3,620 bytes of code and
data. See [TESTING.md](TESTING.md) for the hash, reproduction commands,
host coverage and device trials. On a MKII playing a 120 BPM pattern,
mean CPU use rose from 45.9% to 50.1% with MAIN open. A separate dense
pattern reached 98.5% of one frame. These are observations on a development
base with Beat Scope alone. Leave headroom for other modules.

## Authorship and licences

Louis Köhler (@louiskoehler) wrote Beat Scope and its tests. See
[LICENSE](LICENSE) for the MIT terms. The diagrams follow the Modwerk
[sleeve recipe](../../../docs/MODULE_SLEEVES.md) and its shared print filters.

The timing references are Sam Banks’s Euclid, repeat98’s Dub Johnson
and louiskoehler’s Duck. The Modwerk USB Audio module documents the
track and MAIN read-back buffers. Beat Scope subscribes directly to the
base through module_key, module_enc, module_draw and ev_usb_frame.
It patches no stock sites and needs no other module.

## Screens and audio

The [preview](presentation/thumbnail.svg) and [cover](presentation/sleeve.svg)
illustrate a repeating transient. These MKII LCD captures show the
[track](media/beat-track.png), [gain at +6 dB](media/beat-plus.png),
[MAIN at +6 dB](media/beat-mix.png) and [one bar](media/beat-bar.png).
See [capture details](media/capture.json) for setup and credits.
The LCD images are for UI documentation under LicenseRef-OT-UI-Documentation.
Earlier captures are kept with the test record for documentation only.
Beat Scope does not change the audio, so there is no audio preview.
