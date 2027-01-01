# Swirl77 0.10.0 testing

The [release](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/swirl77-0.10) contains `SWIRL77.ZDL`, 13,396 bytes, Delay group 8, ID 948, version 0.10, SHA-256 `86af9c43d8a4244907395a665ff5636506b12a1d509f6585dbe962005bd8e9a2`.

## Test procedure

    npm run test:procedure -- swirl77 --package public/zoom-effects/swirl77/0.10.0/SWIRL77.ZDL

The MS-70CDR runner covers the software checks and package identity. It has no scripted rehearsal, USB test, soak or DSP price step for this model. The file, emulator and on-pedal checks below were separate. The author kept the installation and the test patch. No overnight soak or cold boot was performed.

## Reproduction

The [source](https://github.com/repeat98/ZoomMultistompZDL/tree/a62d55959235adcf1ff0f410c907f3fbb909cab1/src/custom/swirl77) at `a62d55959235adcf1ff0f410c907f3fbb909cab1` builds with Ziddle 1796941187 and TI cl6x 8.5.0.LTS. Set FW to the local original MS-70CDR 2.10 Mac ZIP.

    ziddle effect compile swirl77.c SWIRL77.ZDL --model ms-70cdr --firmware "$FW"

A clean compile reproduced the installed file byte for byte. Ziddle admitted the effect at both simulated addresses and its loader fit check passed. The stock-code checker found no stock code. The comparison with the earlier listening build found one changed byte for the DSP reservation and identical audio in the automated knob and bypass tests.

## On the MS-70CDR, 29 December 2026

Jannik Aßfalg tested the release file on an original MS-70CDR running MIDISTOMP 2.0.5 on Zoom 2.10 at 300 MHz. After a backup, the USB file service installed the file. The readback matched the SHA-256 above. The pedal ran it alone and alongside three other effects. The saved patch was read back with all four effect IDs, enabled states and knob values intact. The DSP bypass mask was clear. The author played all four and reported that they sounded good.

The effect used 4.9% CPU alone and 5.6% in the four-effect patch at RATE 35, COLOR DOWN, LEVEL 41. The allocation of 41 DSP units is based on callback peaks calibrated against ten stock effects. It is a patch reservation. CPU figures come from the pedal’s timing meter, in blocks of eight samples at 44.1 kHz.

The tested order was Fall910, Dusk24 in Echo, Swirl77 and Tide23 in Verb. The meter averaged 62.04% total CPU across six readings and counted no new late blocks across 30 windows of 4,096 blocks. All four reserve 295 of 300 units together. On stock 2.10 the budget is 225, so use fewer effects. A different order with both reverbs active reached 77.6% CPU and flagged a late block. Rapid USB polling also produced late blocks on the starting patch.

Power-cycle recall, exhaustive physical control and footswitch tests, other pedals and unmodified Zoom firmware remain unverified. No reference hardware was used for a direct listening comparison.

## Headroom

The source stress test deliberately overloaded the input. Summed output peaked at 6.64 times full scale. Leave headroom and start at a low monitoring level. This is a software stress result, not a measured analog output level.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| All 202 RATE and COLOR combinations at full LEVEL | Feedback can ring or overload the next slot | Two cycles per setting, then silence | Pass for decay. Overload exceeded full scale, so reduce LEVEL. |
| High load | A chain can exceed the patch budget | Physical pedal, alone and in a chain | Pass in the measured order. A heavier configuration flagged a late block. |
| Patch storage | Fields vary in width | Compared stored IDs, enabled states and knob positions with the buffer | Pass on USB readback |
| Cold boot | Saved controls might initialize differently | No physical power cycle during this test | Not run. No reboot observation was available. |

The [source test record](https://github.com/repeat98/ZoomMultistompZDL/blob/a62d55959235adcf1ff0f410c907f3fbb909cab1/src/custom/swirl77/TESTING.md) separates the software measurements from hardware observations. The panel image is an emulator capture. Octatrack package, Part and project tests do not apply to a ZDL.
