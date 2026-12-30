# Sidechain Compressor

![Sidechain routing and ducked output](presentation/thumbnail.svg)

## Overview

Drive the Octatrack stock **COMPRESSOR** detector from any audio track. A kick on T1 can duck a loop on T5, even though the tracks run on different DSP cores. MON, KEY, KGN, KBAS and KWID join RMS on page 2; all seven stock compression controls keep their stock behavior.

Version **0.2.4-experimental** is built by Modwerk's firmware builder together with the other modules you select, and over USB it is part of the beta base. It replaces 0.1.x's one-knob key filter (KFLT) with a base-width pair: KBAS, a high-pass in Hz, and KWID, a low-pass a set number of octaves above it. The pair isolates the key better (a kick's fundamental without its sub-sonic rumble, say), which keeps the compression smooth at short attack and release times. A COMPRESSOR saved before the module was installed comes up with its side-chain off, so nothing changes until you set a KEY. The results, the cycle figures and the exact memory accounting are in [TESTING.md](TESTING.md).

0.2.4 plays a COMPRESSOR set up on stock firmware as it was saved, with KEY OFF: any KEY above T8 is OFF, and only MON ON plays the key ([#2789](https://github.com/repeat98/modwerk/issues/2789)). Nothing rewrites a stored setting any more. Such a COMPRESSOR also holds KGN at -64 and KWID at 0.5, which would leave a new key almost silent, so the first turn of KEY sets KGN to centre and KWID to OFF, but only where they still hold those stock values. A KGN or KWID you set is kept. Sound and the other controls are unchanged.

0.2.2 lets more modules fit beside it: when another module in your set already runs code from DRAM, the compressor's menu code goes there too, which leaves room for the stock FX2 effects (#1175). On its own it builds exactly as before and takes no sample memory.

0.2.1 moves the module's DSP memory, not its sound: the key bus is now Y $7E00-$7FFF, the tail of the first internal FX2 slot, and the MON words Y $FF0-$FFF, so a DSP machine can use Y $7F0-$9FF beside it. An FX2 effect on T1 or T5 that fills its whole 16,384-word buffer cannot run there while Sidechain Compressor is installed; every stock effect, Mini Verb, E-Verb and BBD Delay fit.

**Changed in 0.2.0.** Page 2 was RMS · (blank) · KEY · KFLT · KGN · MON; it is now RMS · MON · KEY · KGN · KBAS · KWID. A COMPRESSOR saved with 0.1.x keeps its KEY, but its other page-2 values land on different knobs: KGN takes the old KFLT, KBAS the old KGN, KWID the old MON, and MON comes up OFF. It sounds different until KGN, KBAS and KWID are set again.

## Controls

Values below are raw parameter values, rather than milliseconds or ratios. Stock defaults were read locally from the fingerprinted 1.40C descriptor. Native compression parameters stay inherited; the five added defaults are declared in manifest.py.

| Control | Default | Range | Behavior |
| --- | --- | --- | --- |
| ATK | 64 | 0-127 | Stock attack control. |
| REL | 64 | 0-127 | Stock release control. |
| THRS | 127 | 0-127 | Stock threshold; lower it until the selected key causes gain reduction. |
| RAT | 0 | 0-127 | Stock compression ratio. |
| GAIN | 0 | 0-127 | Stock output make-up gain. This is distinct from KGN, which changes the detector input. |
| MIX | 127 | 0-127 | Stock dry/wet balance; 127 is fully processed and 0 is dry. |
| RMS | 0 | 0-127 | Stock RMS detector control, unchanged. |
| MON | OFF | OFF / ON | ON plays the processed key on this receiving track instead of its output, after both effects. OFF is on the left of the switch, ON on the right. Switching it, or changing KEY while it is on, crossfades over 256 samples instead of clicking. A COMPRESSOR saved with an earlier version comes up with MON OFF. |
| KEY | OFF | OFF, T1-T8 | OFF restores self-keyed stock detection; T1-T8 selects that track, including tracks on the other DSP core. A rotary switch on the LCD that moves one position per detent, also with the encoder pressed. A stored KEY above T8 (stock firmware saves 127) reads and plays OFF, and a turn steps from OFF. |
| KGN | 64 | 0-127 | The key's gain before the detector, about -24 to +24 dB; 64 is unity. The LCD shows the stock bipolar offset, not dB. |
| KBAS | OFF | OFF, 20 Hz-19.6 kHz | The key's high-pass, 18 dB/oct Butterworth, on a 1/16-octave grid. The LCD shows Hz. |
| KWID | OFF | 0.5-9.9 oct, OFF | The key's low-pass, 12 dB/oct Butterworth, set as a distance above KBAS (above 20 Hz with KBAS OFF). The LCD shows octaves, and a link clip ties it to KBAS. The two cannot cross. |

Page 1 uses encoders A-F for ATK, REL, THRS, RAT, GAIN and MIX. The SETUP page (page 2) uses A for RMS, B for MON, C for KEY, D for KGN, E for KBAS and F for KWID.

KBAS and KWID filter only the detector key. KGN changes the key level, while GAIN changes output make-up gain. With both filters OFF the key reaches the detector unfiltered. The filters' state lives in stock COMPRESSOR's own per-instance memory and starts over whenever an instance is assigned the effect.

MON replaces the receiving track's committed output after its whole FX1/FX2 chain. Turn it off for normal listening. With KEY OFF, MON has no external key to audition.

## Usage

Select an audio track, hold FUNC and press FX1 or FX2 for SETUP, turn LEVEL to **COMPRESSOR**, then press YES. The effect name and ID remain stock COMPRESSOR. Press the FX button for the main page; hold FUNC and press it to return to SETUP (page 2), which also contains the chooser.

Keep levels low while auditioning the key. Restore self-keying with KEY OFF and MON OFF. Use MIX 0 for a dry comparison or select NONE to remove the effect. Back up projects before switching builds. With Keep stock FX2 effects on, SPRING REV gives up its code space for this module; reassign any slot that used it.

### Quick tutorial: duck T5 from a T1 kick

1. Back up the project, work on a disposable copy, and put a kick on T1 and a sustained sample or loop on T5.
2. Select T5, hold FUNC and press FX1, turn LEVEL to COMPRESSOR and press YES. Press FX1 for the main page; hold FUNC and press FX1 to return to SETUP with the key controls.
3. Set KEY to T1 and leave KGN at 64, KBAS and KWID OFF and MON OFF. On the main page, keep MIX at 127, raise RAT and lower THRS until T5 dips when the T1 kick plays; adjust ATK and REL for the envelope you want.
4. To duck from the kick's fundamental only, set KBAS to about 30-40 Hz and KWID to about 1.2-1.5 octaves. Set MON to ON to hear what the detector hears, then back to OFF.
5. Return KEY to OFF and MON to OFF to restore self-keyed stock compression, or select NONE to remove the effect.

## Compatibility and limitations

It takes COMPRESSOR's row on FX1 and in the FX2 chooser, keeps stock COMPRESSOR's dispatch and carries its code in four guarded hooks per core, so it sits beside other effects without a row of its own. Native octabam and the Modwerk composer were compared on every selection that contains it, with and without the stock FX2 effects.

### Using it with other modules

- **Every other module.** It builds beside each other module on its own, in both menu modes.
- **Larger selections.** 618 of the 1,024 selections of the nine visible modules other than Analog BD that contain it build (786 with 0.1.2). 0.2.0's two ColdFire units (1,314 B, 0.1.2's was 338 B) leave less effect-menu and cave space, so 168 more selections are refused; the smallest is Euclid with Scale Quantizer. The selection checker tells you which applies; removing one module resolves it.
- **Analog BD.** 146 of the 212 Analog BD selections build (162 with 0.1.2): its larger DSP section (677 words a core) no longer fits core A in 16 of them, the smallest Analog BD with Airwindows Chorus.
- **Stock FX2.** With Keep stock FX2 effects on, SPRING REV gives up its code space for this module; PLATE and DARK REV stay. With it off, every stock FX2 effect leaves the FX2 chooser and the stock FX1 effects stay.

Every download carries Modwerk's core logger; the module's pages are identical with and without it.

### Limitations

- Original OS **1.40C**, Octatrack MKI/MKII; the captured panel is MKI.
- Its core-private keybus and cross-core window overlap BusDelay and BusVerb, which Modwerk does not carry; the native resource ledger refuses them beside it.
- A COMPRESSOR set up on stock firmware loads as it was saved and plays with the side-chain off: its KEY (127) reads OFF and its MON byte (1) reads OFF. Until KEY is first turned, page 2 shows stock's KGN -64, KBAS OFF and KWID 0.5. The first KEY turn sets KGN to centre and KWID to OFF where they still hold 0; a KGN or KWID set by hand is kept.
- Over USB, 0.2.4 needs a base release that trusts its controller row (`key_first_turn`, the first turn's two writes under the base's write lease); until that release the USB package stays 0.2.2.
- The DSP figures are emulator measurements of whole core loops on a real project, not chip timing; see TESTING.md.
- Firmware, private project/card state and extracted stock bytes stay local.

## Tests and measurements

[TESTING.md](TESTING.md) gives the source, tool and image identities and the actual results. The two ColdFire units (`sc_cf`, 590 B: the MON/KEY/KBAS/KWID formatters, MON's switch, the MON and KEY step handlers; `sc_ui`, 624 B: the KEY switch and KWID's clip) match their author references. KEY's first turn writes KGN and KWID under the base's write lease on the UI task; nothing runs in the frame interrupt. Both cores place 608 DSP code words and its two tables (16 KEY GAIN words, then 49 key-filter words), the author's instructions with their documented per-core values.

Exact accounting for sixteen instances is **26,124 logical bytes**, including inherited instance/scratch/stack capacities and all authored code/tables, Y windows, descriptor, chooser and extra ColdFire stack. No new heap, SDRAM or delay buffer is allocated. One keyed instance with both filters on and MON ON executes at most **153.38 instructions a sample** in dsp_host (stock COMPRESSOR 72.06, SPRING REV 314.19), 206 cycles a sample in the cycle scan's model. On the author's MKI the frame interrupt read **+0.0 points** installed and used nowhere and with a keyed COMPRESSOR on T5 FX1. The DSP figures are emulator measurements; silicon timing is unmeasured.

On the author's Octatrack MKI (26 October 2026) Modwerk's native image of the module alone ran as reported: KBAS and KWID, MON's switch, KEY's pressed turn, the fades and a power cycle ([evidence/hardware.md](evidence/hardware.md)). On 29 December 2026, 0.2.4's package ran on the same MKI in trials on a development twin of the base that trusts it: a stock-set COMPRESSOR loaded as saved on FX1 and FX2, KEY's first turn, ducking and MON by ear, the scripted pass and a soak with pattern changes (TESTING.md). A released base with this row, Keep and a power cycle with the module kept, and an MKII are not hardware-tested.

## Authorship and licences

Zac Kyoti and the OT Kyoti FW contributors wrote the sidechain source, table generators and standalone build. Sam Banks integrated it into octabam. This import pins the author's Modwerk copy of the module, [`modwerk-modules/sidechain-compressor`](https://github.com/Zac-Kyoti/octatrack-kyoti-fw/tree/b6a2eac/modwerk-modules/sidechain-compressor) at b6a2eac: every source file and `manifest.py` byte for byte.

[LICENSE](LICENSE) and [upstream/LICENSE](upstream/LICENSE) preserve the full MIT terms, copyright and exclusions. Modwerk's original documentation/thumbnail uses MIT. Per-file provenance is in [the import record](../../../imports/sidechain-compressor-b6a2eac.json).

No Elektron firmware or private project/card is part of this source distribution. LCD captures have a separate rights declaration; underlying Elektron rights remain reserved.

## Screens and audio

These unedited LCD captures, taken over USB on an MKI with this version's package installed, show selection/SETUP, the main page and KEY T2 chosen with encoder C. [Capture provenance](media/capture.json) records the navigation, the base, image and package hashes and the setup. [Media rights](media/LICENSE.md) reserves underlying Elektron rights. No audio is included.

![COMPRESSOR selected in FX1 SETUP](media/ot-compressor-selection.png)

![Stock COMPRESSOR main page](media/ot-compressor-main.png)

![KEY T2 selected on FX1 SETUP](media/ot-sidechain-key-selected.png)

The routing thumbnail above is an illustration, not OT UI evidence.

## Developer build

Modwerk builds the module with the rest of its firmware: `scripts/build-module-packages.py` compiles the authored source in the pinned container (`sdk/build/Dockerfile`), and the browser rebuilds the guarded stock fields from the visitor's own 1.40C. To compare it with native octabam yourself, put your own original MAIN OS in a private copy of `sdk/octabam`, run `scripts/export-composition-proofs.py --suite sidechain` (or `sidechain-visible`), and run `node scripts/verify-sidechain-native.mjs` on your 1.40C update; TESTING.md has the steps. Keep out/ images and every generated firmware container private.
