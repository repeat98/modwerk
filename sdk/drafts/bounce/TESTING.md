# Bounce testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

Labels below: **measured** (seen in a run named here), **read** (from a document named here, not re-checked), **inferred** (follows from what is read, not seen), **open**.

## Open questions, first

Settle these before building the rest. Each decides part of the design. Addresses are OS 1.40C (MAIN OS SHA-256 of the `.bin` `34695b60…`); no stock bytes are kept here.

| Question | Why it matters | Result |
| --- | --- | --- |
| Does another module already patch the REC key site? | One owner per stock byte. | **Read**, settled: over USB a module reads keys through the base's `module_key` bus ([OCTATRACK_API.md](../../../docs/OCTATRACK_API.md#core-entry-points)) and patches no key site. Stem Rec's REC detour (`0x40048774`) is in card builds only. `modules:compat` finds no clash with `key:DOWN+REC`. |
| Does stock do anything with DOWN+REC? | A gesture must not move a stock shortcut. | **Measured** (emulator, below): DOWN held + REC (the transport record key ○, code `0x29`) does what REC alone does, toggling GRID RECORDING; DOWN adds nothing. With Bounce, REC alone stays stock and only the combination opens BOUNCE (Stem Rec's UP+REC is the same pattern). |
| Does stock do anything with YES+TRACK? | The fallback gesture. | No longer needed. YES alone on the main screen opens stock's ARM ALL popup (octabam `tools/panel/KEYMAP.md`, **read**), so YES+TRACK would be a poor fallback anyway. Not tested. |
| Does CUE carry a track after its FX? | Merging bakes the FX in by recording CUE. | **Measured in the emulator** (below), not on a unit: with FX1 LO-FI pushed hard, MAIN lost its highs and fell to 3 sample levels, and the CUE bus followed it sample for sample (r = 1.0000, one sample late on the left). CUE carries the track after FX1 and FX2, as core 0's mixdown suggests (octabam `docs/firmware/DSP.md`, "Core 0's frame", **read**). |
| Does a track's recorder take its own output after its FX (SRC3 = the track)? | The single-track bounce relies on it. | **Measured in the emulator** (below), not on a unit: with SRC3 = T1 and FX1 LO-FI, the take played back on a Flex track is T1's crushed output, sample for sample, exactly ten steps later. SRC3's values (**read**, octabam `docs/firmware/PARAM_PAGES.md`, displayed values confirmed on hardware by Bryan T): raw 0 `-`, 1-8 T1-T8, 9 MAIN, 10 CUE. Raw 1 = T1 is measured here; MAIN and CUE are read only. Open: whether the take follows T1's LEVEL (Stem Rec's per-track tap is before the fader; the recorder's own path is not checked). |
| Master track (T8) and Studio mode cue | A take must not record a track twice or miss one. | **Read**: with MASTER TRACK on, the mixdown sums slots 0-6 into T8's input and MAIN is slot 7 (DSP.md). Bounce must refuse T8 as a destination, or handle it, while MASTER TRACK is on. Studio mode: open. |
| Lengths: pattern length, per-track length and scale | The take is one pass of the pattern. | **Read** (octabam `modules/rlen-plen/README.md`, Sam Banks): RLEN counts master-clock 16ths and stops at 64, with no per-track scale term; at MAX the take ends at the next recorder trig. Pattern length and scale: record `0x400eb034 + p·0x8ed8 + b·0x9b340` (scale `+0`, length `−1`, a per-track flag `+1` selecting the track record `0x400e21e0 + t·0x91a`, length `+0x50`, scale `+0x51`). So Bounce computes the take's length from the pattern's or the track's length and scale, not from RLEN. |
| How Bounce sees that the take ended | Once a step while armed, nothing otherwise. | **Read**: a fixed-length take's end is posted at `0x40005e8e`, writing the track's LIMIT word (`0x46c7fe24[track]`); a MAX take never posts it (rlen-plen README). The stock arm writes LIMIT at `0x400069d6` (octabam `verify_rec_threshold.py`). |
| Part fields Bounce writes | Every write is one of these. | **Read** (octabam `docs/firmware/PARTS.md`, `tools/hw/ot_project.py`). Working Part `B + 0x8ed80 + p·0x18b2`, `B = 0x400e21e0 + bank·0x9b340`; per track t, RAM offsets: FX1 id `+0x00+t`, FX2 id `+0x08+t`, machine `+0x22+t` (0 STATIC, 1 FLEX, 2 THRU, 3 NEIGHBOR, 4 PICKUP), Flex slot `+0x2ca+5t+1` (`0x80`-`0x87` = recorder buffers 1-8), recorder setup `+0x602+12t` (INAB INCD RLEN TRIG SRC3 LOOP / FIN FOUT AB QREC QPL CD). A bank file's Part record is 9 bytes later. |
| Changing the machine | The engine must switch voices. | **Read**: stock's only path that runs a machine transition is Part Reload (`0x4004aab4`), which calls `0x400972fc(p, track, old machine)` for each track (PARTS.md). Bounce calls it the same way after writing the machine byte; the unsaved bit (`B + 0x95048`) is set as Part paste does. |
| Pattern trigs and locks of a track | UNDO snapshots and clears them. | Open: octabam `docs/firmware/STEP_LOCKS.md` and the 0x8ed8-byte pattern record. The board finding on stock's shared pattern undo buffer (#2485) applies: Bounce keeps its own snapshot. |
| Trig key colours, MKI and MKII | The merge display. | **Read**: each trig key has two LED bits, the odd one its second colour (KEYMAP.md, MKII). How BOUNCE takes and returns their lamps: open (Track Solo filters the transmitted row without changing stock's bitmaps). MKI: open. |

## Emulator runs

**2 December 2026, stock gesture probe.** `ot_emu` (octabam `f7d7290`, built on this Mac, arm64), the developer's unmodified MAIN OS from 1.40C, MKII panel, `--rtc host`, an empty staged project, transport stopped, no DSP. Keys through `--live`, a screenshot after each step:

| Keys | Screen |
| --- | --- |
| REC | the GRID RECORDING icon on; REC again, off |
| DOWN held, REC | the GRID RECORDING icon on, as REC alone |
| DOWN held, T2 | T2 selected, as T2 alone |

A first run left stock's SET DATE/TIME prompt open, so DOWN edited the date; it is not counted. The screenshots and the probe script stayed outside the repository.

**2 December 2026, CUE after FX.** Same `ot_emu` and MAIN OS, with `--dsp --sequencer --internal-clock`, white noise on inputs A and B, 3 seconds per render. T1 THRU on A+B, trigs on steps 1, 5, 9 and 13, FX2 empty, CUE on with T1's cue level 127. Two renders, FX1 NONE and FX1 LO-FI with every FX1 knob at 127. Core 0's output words compared over the second half of each render:

| Render | MAIN (words 2, 3) | CUE (words 0, 1) against MAIN |
| --- | --- | --- |
| FX1 NONE | flat noise, 16379 sample levels | r = 1.0000 per side (left one sample late) |
| FX1 LO-FI | 94 % of its energy below a quarter of Nyquist, 3 sample levels | r = 1.0000 per side (left one sample late) |

So the CUE bus is the track after its FX. Not checked: Studio mode, MASTER TRACK, a cue level below 127, a unit. The probe script stayed outside the repository.

**2 December 2026, SRC3 = the track.** Same `ot_emu`, MAIN OS and noise, 120 BPM, pattern 16 steps at 1X. T1 THRU on A+B with PLAY on step 1. T1's recorder: INAB and INCD `-`, SRC3 = T1 (raw 1), RLEN 8, LOOP off, a recorder trig for SRC3 only on step 1. T2 FLEX on recorder buffer 1, FX NONE, PLAY on step 11. Each track's post-FX output read from the read-back (octabam `tools/hw/sos_capture.py`, `readback_tracks`):

| T1's FX1 | T1's output | T2 playing T1's take |
| --- | --- | --- |
| NONE | flat noise | T1's output 55,125 samples (10 steps) later, gain 0.72, residual 0.02 % |
| LO-FI, every knob 127 | 3 sample levels, 94 % of its energy below a quarter of Nyquist | the same: 94 % below a quarter of Nyquist, residual 0.01 % |

So SRC3 = the track records it after its FX, the bounce a single track needs. The gain is T2's playback level, not measured further. Not checked: whether the take follows T1's LEVEL, FX2, a unit. The probe script stayed outside the repository.

## On the unit

Not tested.

## Stock flows

Not tested. To compare with and without the module: REC alone (grid recording), TRACK + REC1/2/3 sampling, recorder trigs and RLEN, CUE routing and Studio mode, Part Edit's stock rows, Part Reload and Save, project save and reload, stock track mute.
