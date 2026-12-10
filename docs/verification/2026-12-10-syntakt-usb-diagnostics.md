# Syntakt MWD1 USB diagnostics

The private OS 1.42 build starts from the USB identity already on `base/syntakt-next`. The loader and MAIN hooks have their own PRs.

| Item | Exact build |
| --- | --- |
| SysEx SHA-256 | `9fad71363a2f9b157d69ef6d0cfa87c42c5bba33b66acb98a7e670bafbc2bd0c` |
| Linked MAIN image SHA-256 | `c84576410d7465dcbae3bcc6fe4aab41febaa70a7c994aae93d01db1cbeada0f` |
| Toolchain | ColdFire GCC 13.2.0 |
| Linked image | 7 guarded stock sites, 54,960 bytes free in resident MAIN DDR |
| Container | 1,951,216 bytes, 16,169 bytes of in-place depack margin, 145,936 bytes of upgrade headroom |

| Case | How run | Result |
| --- | --- | --- |
| Whole USB reply and deferred send | Drive the linked stock receive and transmit code in Unicorn with a busy mutex, pending ring data, missing or active descriptor, open stock SysEx and busy endpoint | Pass. Each idle retry submits once. No fixture run reaches the stock wait or tripwire loop. |
| Stock MIDI routing and disabled USB | Send a DIN request and an unrelated USB message, then disable USB with a reply pending | Pass in Unicorn. The first two continue to stock. The pending reply is discarded and a new request works after reenable. |
| Diagnostics bounds and audio load | Send malformed lengths, noncanonical numbers and out-of-range LOG reads | Pass in Unicorn. LOG serves only the log, and LOAD returns unsupported while CPU2 load is unmeasured. |
| Log format | Read the entire 6,148-byte MWDG v2 log in the linked-image harness. Run host tests against the existing Octatrack parser | Pass. The log contains START and BASE. The host rejects a truncated page and closes the MIDI line. |
| Stock PCM path | Run five linked sender and AUDIO parser cases with the MWD1 MAIN and untouched stock AUDIO | Pass in Unicorn. |
| Physical diagnostics and recovery | Install MWD1, read the log at rest and during playback, reconnect USB, and restore stock OS 1.42 | Awaiting the [Syntakt unit test](../../sdk/machines/syntakt/LINK.md#development-diagnostics). |
