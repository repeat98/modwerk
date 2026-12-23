# Octatrack saved modules on a quiet start

The host test restores a saved set after a long wait without a USB command. A cold start with real effects and project menus still needs checking on a unit.

OS 1.40C, source `d9f2d1809` plus this change, development RAM build with packaged audio and the stream channel. SHA-256 of `base.elemod` is `dac2ec1deda69d1149c35c9658637bde641b406e92143c2f8acd168399e8ef2b`.

The ten-second limit in `settled()` releases USB traffic even when the saved set is still waiting. After that, the periodic wake required an already restored set with a pending save. An idle engine could miss both the first safe read and the later visit that delivers project data to modules. The tick now requests service for those visits too. Card work and the checks for playback, recording, disk mode and other card users stay on the engine task.

## Bench run

The owner's Octatrack ran development base `4f6289a1dcdb641f` in RAM. The release base's set was correctly treated as foreign. At tick 3,682 the unit was stopped with no loader errors or stalls. The procedure's Part reader backed out when it did not recognize the Part menu. No save was selected. Subsequent comparisons used read-only checksums.

A separate private RAM build `62d6c95d994afde6` added one early return before the first read until tick 1,800 (30 seconds). At tick 610 the set result was 0 (waiting). After 24 seconds with no host traffic, the first read showed result 4 (foreign) at tick 2,058 with zero loader errors and stalls. Working and saved Part checksums still matched. This demonstrates that the card check ran after the delay. A development base deliberately skips another base's set, so loading the modules themselves after that delay is covered only by the host test. The delay is absent from the candidate.

The software procedure passed steps 1 to 4 with 1,272 SDK cases executed, 70 skipped, 3,741 module pairs and 12 cycle records checked. The emulator and full hardware soak are outstanding. Release checks require a cumulative base rebuild.

After the RAM tests the unit returned to release 0.8.9 (`d1255bc3`). All 22 original modules loaded with zero refusals. The inventory, individual restore results and display matched the starting state. Nothing was flashed.

## Edge cases

| Case | Risk | Check | Result |
| --- | --- | --- | --- |
| No incoming commands after startup | Modules never appear | In `test_modset.c`, block the gate for two minutes past the initial wakes. Only service when the half-second poll asks. Open the gate. | Failed on the previous logic. Both packages now load on the next poll. |
| Gate closes before project reads | A module has no settings | Block the following engine visit, reopen the gate, then check the next poll | Host passed. The wake remains due, then clears without a second install or any write. |
| Normal save and retry | Extra card writes or a lost save | Existing module set, card, fault and power loss cases | Host passed. |
| Cold start without a host | Host mocks cannot establish actual queue timing | Boot with an effect and a project menu saved. Keep playback active past 15 seconds, stop fully, then check both with USB unplugged. Repeat with the card available immediately. | Pending on hardware. |

The guide describes the USB hold. The new idle regression covers what happens when the hold ends before the card is available.
