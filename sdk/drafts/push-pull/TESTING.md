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

## On the unit (14 December 2026, MKII, OS 1.40C, development base 355cfdfa, package fdd6a9f882cb, commit 27c5ce01)

Agent's stage (`npm run test:procedure -- push-pull --package …`, the development package built with `--cycles 330 --cycles-kind executed --state 82`; the default 600 modeled cycles was refused by the loader as RUNTIME_CYCLES):

- Steps 1, 3, 4, 6–10 passed: the base accepted the package, selftest passed with modules 1/1 intact; device:test placed PUSH PULL on six tracks at once (peaks CPU 70.3 %, longest frame 382 µs); a 120 s soak of 2400 operations passed; Part 1 on D02 was put back, working = saved.
- device:price: at rest frame +0.1, CPU −0.1; in use frame +0, CPU +0, DSP +4.1 points. PUSH PULL on T1: core 1 54.2 %, on T5: core 0 52.3 %; all at once CPU 69.1 %.
- By hand, in a 120 s trial: PUSH PULL is the last row of T1's FX1 chooser; picked with YES. Page 1 shows CPS, LBA, KPS, HQ, HBA as in the README; SETUP (FUNC+FX1) shows TUBE, OUT and DELTA. Turned CPS to 150, LBA to 60, KPS to 16, HBA to 40, TUBE to 64 and DELTA to ON; every value showed on screen. CPS, KPS and DELTA move one word per several encoder steps. The trial ended with no crash, stall, freeze or skipped track logged and rolled back; FUNC+FX1's chooser then no longer listed it; a Part reload brought EQUALIZER back on T1.
- `device try --pick T1:FX1:PUSH PULL` (and `PUSH_PULL`) did not find it in the chooser, while device:test's own pick did; picked by hand instead.
- Not run: audio over USB (`rec`) with a sustained sound, FX2, a Part with it saved, the edge cases below.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Six instances, both cores | DSP cost 330 executed a sample | device:test, all at once | passed, CPU 69.1 % |
| Pick on a busy pattern | admission at the 85 % line | not run: preflight asks for at most 6 tracks with trigs | not run |
| Save in a Part, reload, power cycle | stored knob bytes, stepped knobs | not run: needs a Keep, the developer's | not run |
| Loud kick and bass at LBA 127, OUT 0 | +14 dB shelf reaches full scale | not run on the unit: offline renders peak under 0 dBFS at OUT 32 | not run |

Developer's stage (14 December 2026, their MKII on the flashed base 0.8.6 e05aee5b, `npm run module:dev` trials of 120 to 600 s, as reported):

- LBA on a kick and bass loop: the low end fills out ("вроде да").
- DELTA: heard the mids rather than the bass; explained (the dip and the phase shift), kept as it is.
- KPS drew as a round dial, not a switch: the set became 3, 4, 5, 8, 10, 12, 16 kHz; stock's switch draws at most five, so it stays a labelled dial.
- "I turn it and hear no change": LBA and HBA bunched their boost in the top third. Made even in dB along the knob, and the high shelf cut halved, as asked.
- DELTA drawn as the horizontal two-state switch, as asked.
- On build b521876c8 (600 s trial, no crash, stall or skipped track logged): "вроде все хорошо".
- Not reported yet: TUBE at 127 on the unit, clicks when CPS or KPS change, Part save and reload, a power cycle with it kept.

## Stock flows

Not tested.

## Performance

Not measured on a unit. evidence/performance.json not written yet.
