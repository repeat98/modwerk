# Verberation 0.1.0-experimental on Digitakt II

## Software

The [engine checks](../../verberation/README.md) passed. Host and SHARC simulator output matched on all ten SDK vectors, including moving controls, full scale, timing changes and reuse over NaNs. The host impulse tests covered all four sounds, a transparent dry path, 3,318 samples of maximum predelay, a ten-second decay, gate retriggering and separate state.

On 16 December, the credit text in `effect.json` and a header comment changed. The regenerated controls differ only in their source digest (`6e871be836fc6c6b091357a73e750e41a80f3428fdc20735133787fef570da70`). The rebuilt USB package matched the one below byte for byte. The hardware evidence retains the source digest from the original run. No new unit test was performed.

## USB run on 13 December 2026

Modwerk USB session on repeat98’s Digitakt II, OS 1.17. Private VR02 development image with slot 15, controller 8891122f (153,060 bytes), built from the base draft. The released 0.3.0 lacks this slot.

| File | SHA-256 |
|---|---|
| Development base | 79b96b58482a3bb81076c354cccd81cc2fd03daa8f36f317c5ace92d56f8bd68 |
| Installed image | 397c59f3abc0b742fe89508600c7c2f425b0c8ef783722bcb85e4bb42f972d68 |
| USB package b5899e45, 7,456 bytes | f1653ce89d9053ea50d7eeba10e1d828cb7935cc8cfbc44e1fdfe8a5e1f65565 |

The unit restored the original five modules after the OS update. The trial brought the active count to six. Slot 15 acknowledged 7,360 payload bytes with no pending or failed slots. A01, track 16 on the scratch kit. All twelve controls were exercised, including changes between ROOM, PLATE, HALL and 80S. Delay, Reverb and Chorus each showed the effect separately with MIX hidden. Each was returned to stock. The [screen record](capture.json) identifies the captures.

With HALL on track 16, adding a Reverb send at rest was refused with DSP FULL +2%. The provisional budget is 175,000 cycles per instance. The first trial timed out with 80S selected. The unit showed VRBN MISSING until Default was selected.

A second RAM trial measured the same manual track 16 hit over stereo USB at 48 kHz. RMS levels in dBFS are relative to the trigger command. The source was quiet. The stream reported no warnings.

| Track 16 | First 250 ms | 500–1,000 ms | 1,500–2,000 ms |
|---|---:|---:|---:|
| Default | -64.20 | -91.21 | -115.28 |
| PLATE | -63.62 | -77.75 | -94.31 |
| 80S | -64.53 | -89.33 | -114.06 |

Restored Default before Undo. The unit returned to five active modules and the saved inventory matched the original generation 171 byte for byte. No project save or Keep. The development OS remains installed.

## Whole-pattern cost

Short playback windows of about half a second on A01. DSP budget of 666,667 cycles per block. The comparison uses the stock FX routing on this kit.

| Routing | Windows | Mean cycles | Peak cycles | Mean DSP | Peak DSP |
|---|---:|---:|---:|---:|---:|
| Stock | 6 | 282,079 | 300,499 | 42.31% | 45.07% |
| PLATE insert | 6 | 333,634 | 355,650 | 50.05% | 53.35% |
| PLATE on Reverb send | 5 | 288,278 | 309,912 | 43.24% | 46.49% |

Controller peak was 59.5% stock and 60.9% with the insert. SPRING REV is the Octatrack cost target. The two processors have no directly comparable cycle count.

## Listening pass on the same VR02 image

On NEW PROJECT, A01, the owner tried the insert on track 1 and reported liking the sound. PLATE was selected at the start. No comparison across all types was reported.

A 90-second attempt on the earlier kit stalled in CoreMIDI while closing a port. A fresh connection restored Default. Keeping a single MIDI pair open avoided that stall on track 1. Two later trials ran for about four and a half and two minutes respectively. Neither gave five uninterrupted minutes. During panel use the development controller refused trial polls. The unit rolled back, the owner reported that the effect had disappeared from the list, and the screen showed VRBN MISSING. After each attempt the original five modules were active. The last check confirmed track 1 on Default and the original saved inventory. The later development base change for this timeout has no hardware result.

## Still open

Focused listening for clicks and long tails, matched wet levels against stock reverb, extremes on the unit, locks and LFOs, pattern changes, sustained heavy playback, multiple instances and kit recall. Save and restart with the module need a separate approved test. No release-base qualification.

## Test procedure for verberation 0.1.0-experimental on 13 December 2026

Ran `npm run test:procedure -- digitakt-ii:verberation --no-unit --no-emulator --package verberation.mwrm` on the USB package identified above. The first run stopped at the missing procedure record.

The second run at 82fb2fea21bf with the tested working changes passed software checks and verified the package SHA-256 in 16 seconds. The procedure has no Digitakt II pair runner, cycle model, emulator rehearsal or automatic unit steps. The simulator and USB checks above were run separately. The submitter’s feedback is recorded above.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Dirty state and separate channels | Old samples might leak into a new tail | Host reset over NaNs, separate states, moving controls and SHARC vectors | Pass |
| Maximum predelay and long decay | A tap could read outside its slice | Host impulse with PRE 127 and ten seconds at TIME 127 | Pass |
| Retrigger | A held sound could hold 80S open | Host sustain and second hit, then USB tail comparison | Pass |
| Wet send | A return could double the dry hit | Viewed each send independently on the unit | Pass for controls. Wet-level listening still open |
| Simultaneous insert and send | Two instances may exceed the budget | Added a Reverb return with HALL on track 16 at rest | Refused with DSP FULL +2%. Use one at a time |
| End trial during use | A kit could point at an absent effect | Observed VRBN MISSING after timeout, chose Default and repeated Undo | Pass for recovery. Default must be selected manually |
| Continuous knob turns | The panel can block the trial heartbeat | Two separate timed trials on track 1 | Failed on VR02. The unit reverted to the saved set |
| Kit reload and restart | A kit could lose its controls | Outside the temporary trial | Not run. No project save or Keep authorized |
