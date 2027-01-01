# Output Trim

An Analog Rytm MKII mod by @hervemoussalli-ui. Version 0.1.0-experimental, OS 1.74 with the Modwerk base.

**Experimental. It has run in an emulator and, as its author reports, on their own unit, by ear and with the main mix recorded over USB.** What follows is what the code is written to do; see [TESTING.md](TESTING.md).

## Overview

Output Trim turns each rear track output down by itself, from 0 to -12 dB, while the drum keeps its level in the main mix. Use it to match the eight outputs to a mixer or an interface without rebalancing your kits.

On the Rytm a drum's rear output and its place in the main mix share one level control. Output Trim turns the drum down there, then turns it up by the same amount in software for everything else: the main mix, the delay and the reverb.

With every trim at 0 dB the mod touches no audio.

## Controls

GLOBAL > OUTPUT TRIM, after SYSTEM. YES opens the page, NO closes it. The bar under each output is the level that is left; the dotted line is what the trim took off.

| Knob | Rear output | Range |
| --- | --- | --- |
| A | BD | 0 to -12 dB, 0.5 dB steps; 0 by default |
| B | SD | the same |
| C | RS/CP | the same |
| D | BT | the same |
| E | LT | the same |
| F | MT/HT | the same |
| G | CH/OH | the same |
| H | CY/CB | the same |

Tracks that share an output share its trim. The trims are kept with the project, whatever kit or pattern plays; save the project to keep them. On a build without this mod the rear outputs play at stock level. TRACK LEVEL still moves the rear output and the main mix together, as on stock.

## Usage

1. Press GLOBAL, scroll down past SYSTEM to OUTPUT TRIM and press YES.
2. Play a pattern and turn A down: BD gets quieter at its rear output and stays where it was in the main mix.
3. Set the other outputs with B to H, then press NO.
4. To turn the mod off, set every knob back to 0.0.

## What it changes in stock flows

- **Voice routing.** While any trim is below 0 dB, every drum reaches the main output through the converters instead of the analog main bus. All of them move together, so they stay in time with each other. ROUTE TO MAIN still decides which tracks are in the main mix.
- **The open page.** Knobs, arrows, YES, NO and the knobs' presses belong to the page while it is open. Pads, trig keys and transport stay stock's. The page closes when another screen covers the menu.

## Compatibility and limitations

- OS 1.74 only, on the Modwerk base (`ev_fx_sends`).
- Not beside Voice DAC or Sidechain Shaper: all three move the voices off the analog main bus (`compatibility.conflicts`).
- It only turns outputs down.
- While any trim is on, the drums reach the main output 2.6 ms later than on stock. The delay and reverb returns are held back as long, so an effect keeps its distance from its drum. AUDIO IN and EXT IN are not held back; audio played in over USB probably is (not tested).
- A trimmed drum brings more converter noise into the main mix: up to 12 dB more of its own at -12 dB.
- The drums share the PRE return pair with the delay and reverb returns, and very loud mixes clip there.
- Comp Preview estimates from the same level words, so its gain reduction is probably off while a trim is on (not tested).
- The first trim off 0 dB, and the last one back, switch the routing at once: the drums and the effect tails jump by 2.6 ms. The author heard no click, in a long reverb tail either; other sounds may.
- It costs a little audio load at 0 dB, and more with each trimmed output ([TESTING.md](TESTING.md)).
- The separate drum channels over USB should keep their level. Not tested.

### Mod storage

| Field | Scope | Bits |
| --- | --- | --- |
| `output_trim_a` | project | 20 |
| `output_trim_b` | project | 20 |

## How it hooks in

- `ev_fx_sends`, once an audio block: scales the level words of the trimmed voices, scales their converter words back up in place, adds what that restored to the delay and reverb sends, sets the main-disable mask to every voice and adds the voices to the PRE return pair, after holding the effect returns (PRE and POST) back by 124 frames. While OS 1.74 holds its audio engine it writes no level words, so the hook works from the stock words it kept, and puts them back if the trims return to 0 dB.
- The three audio loops are assembly (`src/mix.s`); `src/trim.h` has the same arithmetic in C.
- `ev_settings`, `ev_tick`, `ev_draw`, `ev_enc`, `ev_key`: the menu row and its page.
- No stock site is patched.

## Tests and measurements

See [TESTING.md](TESTING.md). `tests/host_test.c` checks the audio arithmetic on a computer.

## Authorship and licences

By hervemoussalli-ui, GPL-3.0-or-later ([LICENSE](LICENSE)). The voice routing through the PRE pair, its addresses and its level follow chevyone's Sidechain Shaper (GPL-2.0-or-later). The level words, the converter's four-block lag and the two hot slots come from the notes in [rytm-mods-src](https://github.com/Iced-Cream/rytm-mods-src). The menu label follows filefolder's Light Taps (GPL-3.0-or-later). Stock firmware is referred to by address only; nothing of it is copied.

## Screens and audio

![The GLOBAL menu with OUTPUT TRIM selected](media/output-trim-menu.png)

![The page with BD at -6.0 dB, LT at -12.0 and CY/CB at -1.5](media/output-trim-page.png)

Emulator captures ([media/capture.json](media/capture.json)). No audio yet.
