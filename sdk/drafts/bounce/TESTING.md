# Bounce testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Open questions, first

Settle these on the emulator with the developer's own OS 1.40C before building the rest. Each decides part of the design.

| Question | Why it matters | Result |
| --- | --- | --- |
| Does CUE carry a track after its FX? | Merging bakes the FX in by recording CUE. If CUE is before the FX, record MAIN with the other tracks muted for the take instead. | Not tested |
| Does a track's recorder take its own output after its FX (SRC3 = the track)? | The single-track bounce relies on it. | Not tested |
| Studio mode cue, and a master track on T8 | A take must not record a track twice or miss one. Handle it or refuse with a clear message. | Not tested |
| Does another module already patch the stock site where REC is read with DOWN held? | One owner per stock byte. If Stem Rec's UP+REC detour sits there, use YES+TRACK or propose a shared key hook. | Not tested |
| Does stock do anything with DOWN+REC or YES+TRACK? | A gesture must not move a stock shortcut. | Not tested |
| Lengths over RLEN's 64 steps | The module records with MAX and stops the recorder itself on the last step; the loop must be gapless. | Not tested |
| Working Part and pattern addresses: machine type, Flex slot, FX1/FX2, recorder setup, trig masks and locks of a track | Every write is one of these. | Not tested |
| Which colour channels the trig keys have, MKI and MKII, and how BOUNCE takes and returns their lamps | The merge display, and stock's trig lamps after closing. | Not tested |

## On the unit

Not tested.

## Stock flows

Not tested. To compare with and without the module: REC alone (grid recording), TRACK + REC1/2/3 sampling, recorder trigs and RLEN, CUE routing and Studio mode, Part Edit's stock rows, Part Reload and Save, project save and reload, stock track mute.
