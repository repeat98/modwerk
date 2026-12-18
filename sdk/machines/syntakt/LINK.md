# Syntakt USB MIDI link

The OS 1.42 link preflight runs against an official OS file supplied locally. It checks the candidate SysEx receive and UI tick sites against the resident base and runs the stock USB transmit path in Unicorn. The fixture supplies the initial queue, USB register and task state. It records packet submission to that fixture and does not model USB transfers to a host.

```sh
node scripts/verify-syntakt-usb.mjs --firmware /private/Syntakt_OS1.42.syx
```

Use the repository's Node version and Python with Unicorn installed. `MODWERK_PYTHON` selects the Python executable. The command prints the stock hash, checked sites and observations. It uses no connected device and writes no files.

## OS 1.42 findings

The guarded sites are the shared SysEx router entry (`0x40104cae`, eight bytes) and the UI tick call (`0x4000a220`, six bytes). Both are whole instructions and clear of all five sites in the resident base.

With USB port 2, the stock MIDI sender (`0x40106728`) takes the USB mutex (`0x454e4ab0`) before it calls the packet writer (`0x40004a20`). The preflight uses one complete synthetic Modwerk reply of 11 MIDI bytes. It observes four USB MIDI packets when the fixture has room and provides a ready transfer descriptor. With USB MIDI off the call returns without writing packets. Three other fixture states reach waits while the caller owns the USB mutex.

| State before sending | Observed path |
| --- | --- |
| 4,092 bytes pending in the transmit ring | Repeated capacity checks at `0x40004a8e` through the instruction limit. The writer hasn't queued any bytes. |
| Room in the ring and no free transfer descriptor | Reaches the kernel event wait at `0x40001792` for the descriptor pool. The harness stops before scheduling another task. |
| A descriptor offered with its active flag set | Repeated active-flag checks at `0x40005a7e` through the instruction limit. |

The kernel's mutex try-acquire at `0x400019f8` returns immediately for both an idle lock and a lock held by another task. The identity prototype uses it before inspecting the ring, the transfer descriptors and the stock SysEx state.

## Development identity

Build the local `MWU1` image with the [ColdFire toolchain](../../syntakt/core/README.md) and Unicorn.

```sh
node scripts/verify-syntakt-base.mjs --firmware /private/Syntakt_OS1.42.syx --out /private/syntakt-usb --usb-link --verify-stream
```

On a Syntakt running that development build, use `npm run device -- identify --machine syntakt` to request the identity. The reply reports the build marker and its stock OS version. `status --machine syntakt` is the existing Synfact reader.

The beta Status page is `#syntakt/unit`. Connect there to read the same identity in the browser. The developer MCP reads it with `device_status` and `{"machine":"syntakt","firmware":"modwerk"}` after startup with `--syntakt-midi`.

The prototype accepts one USB identity request at a time in the [Rytm's Modwerk SysEx framing](../analog-rytm-mkii/LINK.md). The UI tick defers while the lock is busy, the ring or endpoint holds data, a stock SysEx is open, or the next descriptor is unavailable. It masks interrupts across the final checks and one submission to an empty endpoint, which takes the direct path in the fixture. The router passes other commands and DIN traffic through to stock, and the tick still returns the stock redraw result.

The build checks that each busy state returns from the UI call, then submits the original reply once when the fixture clears that state. It also checks the disabled USB case, the empty ring at its wrap point and stock router passthrough. Unit qualification still needs sustained MIDI and playback, concurrent Transfer traffic, USB mode changes, and host pause, resume and disconnect. Measure time spent with interrupts masked on the unit before using this path beyond the development build. [MWU1 verification record](../../../docs/verification/2026-12-04-syntakt-usb-identity.md)

## Development diagnostics

The private OS 1.42 MWD1 build keeps the Syntakt identity and uses the Model:Cycles command numbers and 7-bit encoding for diagnostics:

| Request | Command | Reply |
| --- | --- | --- |
| `ident` | `0x01` | Syntakt identity, stock version and MWD1 build marker |
| `diag` | `0x22` | Address and length of the resident diagnostic log |
| `load` | `0x23` | Bad request until the CPU2 audio load has a meter. The host reports unsupported |
| `log` | `0x24` | Requested offset, count and up to 128 packed bytes inside the log |

LOG exposes the binary MWDG v2 layout from the [Octatrack's diagnostic header](../octatrack/elekloader/diag.h). The same [site parser](../../../src/engine/elekloader/device-log.ts) reads Model:Cycles and the Octatrack. MWD1 records START and BASE in RAM and builds the log on the first diagnostic read each boot. It has no persistent log, measured load entries, crash or stall snapshots. The text `OCTAMOD.LOG` in [the logging SDK](../../runtime/logging/FORMAT.md) serves the Octatrack's card checkpoint flow.

```sh
node scripts/verify-syntakt-base.mjs --firmware /private/Syntakt_OS1.42.syx --out /private/mwd1 --usb-diagnostics --verify-stream --elemod
node scripts/machine-syntakt-diagnostics.ts ident
node scripts/machine-syntakt-diagnostics.ts diag
node scripts/machine-syntakt-diagnostics.ts log
node scripts/machine-syntakt-diagnostics.ts load
```

Install the exact local MWD1 SysEx with stock Transfer and close Transfer before opening the MIDI port. Read the log with the transport stopped, then read it again during playback. Expect two records, START and BASE, and normal playback and panel response while the log is read. Disconnect USB, reconnect and repeat the read. Finally reinstall the official OS over USB and verify that it starts and plays normally. Use the [stock MIDI DIN recovery path](README.md#flash-and-recover) if the unit needs its startup menu. Only a physical unit qualifies this build.
