# Dusk24

Sixteen stereo tap patterns feed a pair of reverb programs or a repeating echo.

## Overview

Four pairs of reflections place each hit at a different point in the stereo field. Med and Long recirculate moving taps. In Echo you choose the time between repeats and keep the early pattern.

**Start with RTN at 24 and FDBK at 53. Leave headroom for the return. There is no output limiter.**

## Usage

Use the page buttons to move between the three sets of knobs.

### Quick tutorial

1. Add Dusk24 to a spare slot in the Delay group on the original MS-70CDR.
2. Select Rpt4, set FDBK to 53 and RTN to 24, then choose Echo and TIME 217 on page three.
3. Play a single rimshot. Sweep TAPS from 0 to 100 to move from the first pair to the last.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | PAT | Room4 | Chooses one of 16 stereo tap patterns. Room 1–4 spread out the reflections. The four combs color sustained notes. Thick, Cloud, Slap 1, Slap 2 and Late cluster the taps. Repeat 2–4 use small differences in arrival time for stereo movement. |
| 1 | FDBK | 89 | Feeds the selected path back into the input. At zero you hear only the fixed taps over the dry sound. Range 0–100. |
| 1 | RTN | 65 | Adds the wet sound to the original stereo pair. Range 0–100. |
| 2 | LOcut | 12 | Takes bass out of both the send and the recirculating sound. Range 0–100. |
| 2 | HIcut | 12 | Darkens the initial reflections and each successive pass. Range 0–100. |
| 2 | TAPS | 25 | Balances the four pairs. At 0 or 100 only the first or last pair sounds. At 50 they are equal. At 25 they taper by about 3 dB per pair. Range 0–100. |
| 3 | MOVE | 50 | Sets reverb tap speed. 50 uses the patent's example periods. 100 runs four times faster. Slow settings reduce loop gain to avoid ringing. Range 0–100. |
| 3 | MODE | Long | Med builds up more quickly. Long has a slower, uneven decay. Echo replaces the moving return with one fixed tap. |
| 3 | TIME | 185 | Sets the Echo feedback interval in milliseconds, 1–255. The lowest two positions both select 1 ms. The two reverb modes ignore this knob. Range 0–255. |

## Compatibility and limitations

The SST-282 inspired the timing design. The tap patterns are interpretations. The wet path sums both inputs to mono before spreading the taps across stereo. The effect takes one Delay slot and reserves 80 DSP units out of 225 on stock 2.10 or 300 on MIDISTOMP 2.0.5. The effect used 9.5% CPU alone in Long mode and 9.4% in the four-effect patch at Rpt4, Echo, TIME 217, FDBK 53, RTN 24.

Back up the pedal before installing. Select the effect in the library, sync the set over USB and restart the pedal. The hardware test used MIDISTOMP 2.0.5. See [the test record](TESTING.md) for what ran, including the limits of the four-effect patch.

## Tests and measurements

The USB readback matched the release file. The pedal ran it alone and in a saved four-effect patch. The author played all four and reported that they sounded good. The [test record](TESTING.md) identifies the exact release and its measured load.

## Authorship and licences

Jannik Aßfalg wrote the effect and drew the panel and diagram under MIT. The compiled file includes Berbasoft’s Ziddle C runtime under 0BSD. See [the licences](LICENSE), [source and design references](https://github.com/repeat98/ZoomMultistompZDL/tree/6ff21ee3b04c7d7cee783855b27a2ea374e485f4/src/custom/dusk24) and [release 0.10](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/dusk24-0.10).

## Screens and audio

![Dusk24 panel with PAT, FDBK, RTN](media/dusk24-screen.png)

In the Delay group, turn PAT from Room4 to Rpt4 to space out the reflections. The static panel comes from the effect file. The pedal draws the dials over it.
