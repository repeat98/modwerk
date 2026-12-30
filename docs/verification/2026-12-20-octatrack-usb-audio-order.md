# Octatrack USB Audio order on reconnect

The candidate restores the earlier USB interface order for a host that requests the Microsoft OS 2.0 descriptor set. [Issue #3104](https://github.com/repeat98/modwerk/issues/3104) remains open for a Windows test. This is a mitigation until the trial survives a real reconnect.

OS 1.40C, source `d9f2d1809` plus this change, development RAM build with packaged audio and the stream channel. SHA-256 of `base.elemod` is `d361f433eb80773aa48b4129a75933415a4df07c1c88d19ac7e13fd6b095dd77`.

[The 0.8.8 change](2026-12-18-octatrack-usb-and-retrial.md) moved the audio association before MIDI so older ALSA would see the audio terminals. The interface numbers stayed the same. A successful upload followed by the old set returning after the reconnect deadline is consistent with the new configuration failing to enumerate. The report cannot identify which driver or USB request failed.

EP0 records a nonempty request for the Microsoft descriptor set. A BOS read alone tells us nothing about the host. The next composition while off the bus puts MIDI interfaces 2 and 3 before audio interfaces 4 and up. A bus reset preserves the hint. Loss of bus power clears it. An already composed configuration stays untouched until the next regular change. There is no additional disconnect, timeout extension or automatic Keep.

## Bench run

The owner's Octatrack ran development base `f6eab34d3f985a19` in RAM. On macOS, the published USB Audio 0.4.3 package configured for Main stereo (`545904a44e870bc8`) settled in 2.5 seconds and stayed active for a 12-second timed test. The Mac saw interfaces 0, 1, 4, 5, 2, 3. After Undo, a direct Microsoft descriptor read returned 178 bytes including WinUSB. With the same package the Mac then saw 0, 1, 2, 3, 4, 5. MIDI and audio drivers attached, the link settled in 2.5 seconds and the package stayed active for 26 seconds through the development bridge.

Both tests logged no crash, stall, freeze or skipped track. Both rolled back on command. The device reported four reconnects, none forced, the starting empty development inventory, no loader errors and unchanged working and saved Part checksums. No browser, Windows driver, Keep, streaming or cold start was tested.

The software procedure passed steps 1 to 4 with 1,273 SDK cases executed, 70 skipped, 3,741 module pairs and 12 cycle records checked. The emulator and full hardware soak are outstanding. Release checks require a cumulative base rebuild.

After the RAM tests the unit returned to release 0.8.9 (`d1255bc3`). All 22 original modules loaded with zero refusals. The inventory, individual restore results and display matched the starting state. Nothing was flashed.

## Edge cases

| Case | Risk | Check | Result |
| --- | --- | --- | --- |
| Previous layout had Audio first | Overlapping copies leave damaged MIDI descriptors | Request Microsoft order, simulate bus reset and switch profiles. Compare all four slots byte for byte with the original order in `test_usb_audio_order.py`. | Host failed before the change and passed after it. |
| Change profile or Undo | The wrong interface or length survives | All six layouts with input off, AB, CD and ABCD, both speeds, both descriptor types, return to MIDI alone | Host passed. |
| Other hosts | Older Linux loses audio terminal links | Lose VBUS and recompose. Check the existing default order, terminal and clock tests. | Host passed. |
| Windows with fresh and existing driver setup | The Microsoft request may be missing or too late | On a Windows host capture the descriptor requests, add USB Audio from the browser, verify the trial stays open, Keep, then check MIDI, audio and removal. Repeat after a cold start and test Linux. | Pending on hardware. |

The earlier tests covered Linux ordering. The extra case checks both directions of the change and the lifetime of the host hint.
