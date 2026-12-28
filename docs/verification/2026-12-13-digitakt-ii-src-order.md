# Digitakt II SRC audio group, 13 December 2026

A locally linked Elastic appeared after GRID and above the MIDI divider.
YES twice selected the machine. Only the emulator ran this build.
The base owner still needs to check the selector and rollback on a real unit.

## Build and procedure

Source `f6037d20639d`, Digitakt II OS 1.17. Base candidate SHA-256
`9e34f3de03f04c137216788bfd4ac7516cd02b95e51f98a9974d9ea63ddaf953`.
The release binding and hosted base are unchanged.

`npm run test:procedure -- --base digitakt-ii --package <candidate.elemod> --no-unit`
passed steps 1 and 3. The SDK ran 1,166 cases with 91 skips. The first run
while generating the candidate had a footprint mismatch. Restoring the published
binding and rerunning the whole procedure passed. The runner has no automated
DT2 combination, DSP cost or emulator stage. The following checks were run separately.

## Edge cases

| Case | Risk | Check | Result |
| --- | --- | --- | --- |
| Empty table or failed allocation | Lose stock rows | Host C fixture in `sdk/tests/test_dt2_src_order.py` | Original vector kept |
| Mixed audio and MIDI, missing MIDI row | Misplaced row or divider | Same fixture with unsorted IDs and two stock vectors | Audio in type order before MIDI, added MIDI last |
| Removed or unknown type | Stale kit assignment | Same fixture | Falls back to SAMPLE on kit load |
| Selecting the added row | Cursor or divider follows the numeric ID | Digikit panel, image `279b6a06c4b3f64fc93d6899e8506ffb12801e31e5b4ba3ff11424f126883355`, FUNC + SRC, DOWN past GRID to MIDI, UP, YES twice | ELASTIC above the divider. Kit type 9 and its SRC page confirmed |
| Other modules | Exceed controller RAM | Linked Elastic, Mute Latch, Euclidean Scale and Track Names | Passed, image `eaf8a79dc481ddbe75f3d64048fc8f7cf45aa54e6fdabee40b3ee6ee8bd49f76` |
| Oversized set | Install a partial image | Added Chord Arp to that set, then retried without Elastic | Link refused both, respectively 20,440 and 19,252 bytes over budget |
| Install, removal, maximum set, Undo, expiry and recovery | Starting set or project changes | Hardware procedure steps 6–12 | Not tested |

No unit test, soak, live playback cost or physical panel assessment.
