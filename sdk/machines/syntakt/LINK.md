# Syntakt USB MIDI link

The OS 1.42 link preflight runs against an official OS file supplied locally. It checks the candidate SysEx receive and UI tick sites against the resident base and runs the stock USB transmit path in Unicorn. The fixture supplies the initial queue, USB register and task state. It records packet submission to that fixture and does not model USB transfers to a host.

```sh
node scripts/verify-syntakt-usb.mjs --firmware /private/Syntakt_OS1.42.syx
```

Use the repository's Node version and Python with Unicorn installed. `MODWERK_PYTHON` selects the Python executable. The command prints the stock hash, checked sites and observations. It uses no connected device and writes no files.

## OS 1.42 findings

The candidates are the shared SysEx router entry (`0x40104cae`, eight bytes) and the UI tick call (`0x4000a220`, six bytes). Both are whole instructions and clear of all five sites in the resident base. They still need a native handler and qualification with stock traffic.

With USB port 2, the stock MIDI sender (`0x40106728`) takes the USB mutex (`0x454e4ab0`) before it calls the packet writer (`0x40004a20`). The preflight uses one complete synthetic Modwerk reply of 11 MIDI bytes. It observes four USB MIDI packets when the fixture has room and provides a ready transfer descriptor. With USB MIDI off the call returns without writing packets. Three other fixture states reach waits while the caller owns the USB mutex.

| State before sending | Observed path |
| --- | --- |
| 4,092 bytes pending in the transmit ring | Repeated capacity checks at `0x40004a8e` through the instruction limit. The writer hasn't queued any bytes. |
| Room in the ring and no free transfer descriptor | Reaches the kernel event wait at `0x40001792` for the descriptor pool. The harness stops before scheduling another task. |
| A descriptor offered with its active flag set | Repeated active-flag checks at `0x40005a7e` through the instruction limit. |

The kernel's mutex try-acquire at `0x400019f8` returns immediately for both an idle lock and a lock held by another task. It is a candidate for the link's admission check. Ring capacity, descriptor availability and an open stock SysEx message need checks of their own before the link can send a complete reply without waiting. The native call chain above should stay out of the link's UI tick while it can enter any of those waits.

Before enabling an identity reply, run the link's own path with the three states above and verify it defers each reply while leaving stock queues untouched. On the unit, check that it resumes when the host reads again and handles disconnects and mode changes while Transfer, MIDI and playback continue to work. Use the existing [Modwerk SysEx framing](../analog-rytm-mkii/LINK.md) for identity and diagnostics.
