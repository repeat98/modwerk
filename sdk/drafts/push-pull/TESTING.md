# Push Pull testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Render gate (dsp_host, 13 December 2026, this draft)

`python3 verify.py`: every gate passes (bit-exact against reference.py at defaults, the dearest setting, every CPS and KPS, automation, trig split, dirty state, two seeds, over-range words, two instances, TUBE and DELTA; silence and burst tails end in digital silence; the fixed-point build within 0.3 dB of the float design from 40 Hz to 12 kHz). Cycle meter: 247.2 instructions a sample at the defaults, 328.8 at the dearest setting (worst stock SPRING REV: 314).

## Sound quality (npm run fx:audit, dsp_host renders, this draft)

- Flat (defaults) and EQ only at its dearest (LBA, HBA 127, KPS 16, HQ 0): every row ok, aliasing under -94 dBc, idle digital silence, DC ok.
- TUBE curves only the part below 3 kHz (the highs pass beside it), at 1x for budget. Its range ends at half the fitted drive: at the old full drive the bass drowned in the overdrive (developer, by ear on the dsp_host renders, 13 December 2026). TUBE 64 and 127: every row ok but a 9.1 kHz tone at -1 dBFS (-59.1 and -51.1 dBc, audit limit -60). Dearest setting (HBA 127 at KPS 16 adds about 16 dB at 9 kHz): the -1 dBFS tones at 5.3 and 9.1 kHz hit the output rails, which is OUT's level, not TUBE; every other row ok.
- Idle: digital silence at every setting. DC after 1.5 s: at most -54 dBFS (limit -45).

## Knob clicks (block-phase step census, dsp_host, this draft)

A 438.75 Hz tone at 0.3 FS while each knob turns: LBA -88.6, HBA -77.3, HQ -95.5, OUT -90.6, TUBE -62.5, CPS -70.0, KPS -69.4 dBFS. LBA's two gains glide per sample (was -55.3 before). TUBE, CPS and KPS still step once a call: not yet fixed.

## On the unit

Not tested. Waiting for the Songbook session to finish with the MKII.

## Stock flows

Not tested.

## Performance

Not measured on a unit. evidence/performance.json not written yet.
