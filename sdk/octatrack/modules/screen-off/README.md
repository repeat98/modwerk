# Screen Off

Version `0.2.0-experimental`. Hold UP and tap NO. The screen goes black until you do it again. The pattern, the sound and the trig lamps keep going.

The MKII already dims the OLED after five minutes without a key or a knob, and turns it off after an hour, and only while the sequencer is stopped. This is the blank you can ask for now, including while a pattern plays.

On a MKII the page is still drawn behind the black screen, so a program that reads the display over USB sees it as usual.

## Overview

Screen Off is a front-panel shortcut. It has no page and no knob. Installing it changes nothing until you use the chord.

While the screen is black, every other key and every knob still does its usual job. You just cannot see the page. Hold UP and tap NO again and the page you were on comes back.

UP on its own still moves through a list. NO on its own still disarms, or steps back. The chord is NO pressed while UP is already held.

## Controls

There is no control to turn. The blank is either on or off, and off is where it starts.

| Chord | What happens |
|---|---|
| Hold UP, tap NO | The screen goes black, or comes back if it was already black. |
| UP alone | Unchanged. In a list, the highlight still moves. |
| NO alone | Unchanged. It still disarms, or steps back. |
| Any other key or knob, while the screen is black | Does its usual job. The screen stays black. |

## Usage

Use it when the Octatrack is on and you are not looking at the page: a long loop, or stepping away without waiting for the stock saver. While the screen is black the stock saver waits. It starts again from zero when the screen is back.

### Quick tutorial

1. Hold UP and tap NO. The screen goes black. Let go of both keys.
2. Press PLAY, or turn a knob. The Octatrack does it, and the screen stays black. The trig lamps still show the pattern.
3. Hold UP and tap NO again. The screen returns to the page you left.

## Change to a stock flow

- **What changes, and for whom.** While Screen Off is installed, NO pressed with UP already held blanks the screen or brings it back. That NO does not also disarm, and it does not answer a question on screen.
- **Why.** FUNC + NO is already Temp Save, including a second press. UP + NO is free, and it is one press rather than a timed double tap. The screen has to be able to go black while a pattern plays, which is when the stock saver stays lit.
- **What you do differently.** Hold UP, then tap NO. In a list, the UP press can move the highlight by one step before the screen goes black.
- **Only while the module is installed.** Remove it and UP + NO is stock again: NO does whatever NO does with UP held, which on the pattern screen is just NO.
- **Neighbouring flows.** UP alone, NO alone, FUNC + NO and FUNC + YES are left alone. Not compared on a unit.

## Compatibility and limitations

OS 1.40C. It needs the Modwerk base, installed over USB. The base is what hands the module each key and each composed frame. A card build that never calls those hooks will not blank the screen.

On a MKII the panel is sent one black frame and then nothing, until the chord. The Octatrack keeps drawing the page in memory, which is what a picture over USB copies. The panel is not powered down; neither does the stock saver after its hour, which also sends black.

Three things light the screen while it is black, and it goes dark again after them: the Modwerk base's BASE UPDATE screen, which asks you to keep the power on, its MODWERK SYNC box, and, for half a second, the STOP the base presses itself before it changes modules while a pattern plays.

You can remove the module while the screen is black. While a pattern plays the whole page comes back by itself; with the pattern stopped, any key brings it back. For this, a picture over USB is black for as long as STOP is held down, and shows the page again when you let go.

On an MKI the frame itself is cleared, as in 0.1.0: a picture over USB is black too, and the backlight may stay on behind a blank glass.

The blank is forgotten when you power off. It is not part of the Part or the project. The stock saver still dims and switches off on its own schedule when this blank is off.

On a MKII the author reports the display completely black, also while a pattern plays, and the whole page back, with this module alone and beside 36 others; part of that was seen with an earlier build of this version. An MKI is not tried. What ran, and what did not, is in [TESTING.md](TESTING.md).

## Tests and measurements

The host gate, the emulator runs and the unit reports are in [TESTING.md](TESTING.md). The linked image is 1,444 bytes, 16 of them state. On a MKII it adds nothing measurable to the frame interrupt or the CPU meter, with the screen on or black.

## Authorship and licences

jonathanwardle1992-beep. MIT, in [LICENSE](LICENSE). No Elektron firmware or extracted code is included.

## Screens and audio

Screen Off draws no page of its own. There is no screenshot and no audio preview. The stock page goes black, and comes back as it was.
