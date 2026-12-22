# Macros

Version 0.1.0-experimental, by Aleksander (@aleksanderfourfloor), Vibseek. A draft: see TESTING.md for what ran on a unit.

Two pages of six macros. Each knob, A to F, changes one parameter on the audio tracks you choose, so you can work across tracks and pages without leaving the page.

## Controls

| Do this | What happens |
| --- | --- |
| Click LEVEL | opens the page from SRC, LFO, AMP, FX1 or FX2; closes it again |
| Turn A-F | moves the parameter on every chosen track by the same amount |
| Click a knob | selects it (its cell lights up); click it again, or press NO or YES, when done |
| Turn the selected knob | chooses its parameter |
| T1-T8 with a knob selected | first tap adds the track, the second inverts it (it moves the other way), the third removes it |
| RIGHT, LEFT | page 2, page 1: six more macros |
| YES with none selected | shows the help again |
| NO with none selected | closes the page |

A page key (SRC, AMP, LFO, FX1, FX2) closes it and opens that page. UP, DOWN, a menu or MIDI mode close it too. The trig keys and transport work as usual, and so do FUNC or CUE with another key.

The page is the same from every track, and each knob has its own tracks: A can be T1's filter, B T3's volume. A cell shows the page and parameter, its value on the first chosen track, and the eight tracks: a numbered square is in, a number between two lines is inverted, a dot is out. `EMPTY` has no track yet. `1/2` or `2/2` in the middle is the page.

Until you have seen the help, a small hint shows for a few seconds after a start, never while playing. The first time you open the page, seven short animated steps show how it works: YES or RIGHT for the next, LEFT back, NO to skip.

## Good to know

- MKII only: the MKI has no knob presses.
- The assignments are shared by all projects and survive a power cycle. Values are saved in the Part, as with stock knobs.
- A macro names a knob position. On tracks with different machines or effects it can be a different parameter.
- No parameter or scene locks from this page. In live recording a macro moves the sound, but its turns are not recorded; a stock knob's are.
- SETUP parameters and MIDI tracks are not included.

## Compatibility

Patches no stock code. It takes a click of LEVEL (stock still shows the level; held and turned, LEVEL works as before from its second detent), and the whole screen while its page is open.
