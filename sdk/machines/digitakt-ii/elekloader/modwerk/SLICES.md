# An added machine that stands for SLICE (proposal, OS 1.17)

An added machine with `stands_for` 6 borrows SLICE's knobs, names and SRC view through the [machine list](MACHINES.md). Eight other places in the OS compare the track's own type with 6, so without these sites such a machine gets no slice menu. [machine-slices.s](machine-slices.s) asks `core_machine_stands_for` there, for added types only: two of the sites run in the audio frame, so stock types answer at once. Stock types, machines standing for another type and empty types continue as on stock. No module uses this yet.

| Site | Bytes | What it decides |
| --- | --- | --- |
| `0x4005fbec` | 8 | YES on the SRC page opens the slice menu |
| `0x40030e1e` | 8 | a key press writes its slice |
| `0x4004923e` | 6 | LIVE RECORDING writes the slice |
| `0x4002e600` | 6 | the audio frame passes on the slice a trig names |
| `0x4002ec1e` | 6 | a new note sends its slice's start, end and loop point to the sound chip |
| `0x4005c936` | 6 | the number of slices; stock answers 1 for any other machine |
| `0x4005da60` | 12 | the trig keys show slices (GRID, type 4, shares this test) |
| `0x4005f8f8` | 6 | CREATE LINEAR and RANDOM LOCKS include a trig whose locked sound is SLICE |

[base.json](../base.json) holds the SHA-256 guards.

## Left as stock

- `0x400380ea` and `0x4005071a` also compare a byte with 6, but choose among three rows of 16 bytes: they read as the LFOs, not the machine.
- `0x4003ae02`, a method of the OS's sound parameter set, answers whether a parameter belongs to the track's type. It says no for every added machine, those standing for SAMPLE included. No call through its table entry was found (static read), so its effect, if any, is unknown.

## Check

Build a private base-only candidate with `scripts/digitakt-ii-candidate.py`, then run with Node 24 and Python with Unicorn 2.1.4:

```sh
python3 sdk/machines/digitakt-ii/tools/check_slice_image.py /private/candidate /private/Digitakt_II_OS1.17.syx
```

It runs the pieces around the eight sites of the final image in a CFV4E CPU and compares end address, calls and their arguments, memory writes, kept registers and stack with stock: type 7 standing for 6 against stock SLICE, every other type against itself. The surrounding OS calls are simulated. It does not boot the OS, open CREATE SLICE GRID or EDIT SLICE POINTS, draw the screen or play sound.

## Slice points on the way to the sound chip

Static read. A trig's slice number uses SAMPLE's START slot (31), LEN slot 32. The points belong to the track's sound: the count at `+316`, then 12 bytes a slice from `+320` (start, end, loop point). On a new note the audio frame looks them up and writes three 32-bit values, high half first, at `0x80005348 + 96 * track` plus 238, 242 and 246. So a player needs no slice table.

On the sound chip the stock setup (`0x1c24e9`) runs for both voices of every track and stores the three values without a type test, as 32-bit words 7, 6 and 5 before the voice's parameter record (`0x250738 + 0xdc * voice`, byte addresses). An end of -1 is the sample's end. This ran in the vendored SHARC simulator on the stock code with a made-up frame, for track 1 only, not on a unit.

Not checked yet: saving a project with such a machine.

## USB packages

A USB machine names SAMPLE (0) or SLICE (6) in the byte after its labels ([machine-packages.c](../base/machine-packages.c)). Bases built before this refuse a package with 6 there. Packages standing for SAMPLE do not change.

The sound chip does not follow yet: the selector words of types 7 to 10 are fixed when the image is built, SAMPLE's for the USB types. So a USB machine standing for SLICE gets SLICE's controls, while the stock voice setup on the sound chip still treats it as SAMPLE.
