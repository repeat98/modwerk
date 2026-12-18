# Syntakt MWD1 USB diagnostics

The private OS 1.42 build starts from the USB identity already on `base/syntakt-next`. The loader and MAIN hooks have their own PRs.

| Item | Exact build |
| --- | --- |
| Source revision | `f45cf41fa53b3709b559bdcc28348a49486efd9f` |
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

## Syntakt unit report, 11 December 2026

The submitter ran the [MWD1 unit test](../../sdk/machines/syntakt/LINK.md#development-diagnostics)
over Windows USB MIDI and reported the following results.

| Case | Result |
| --- | --- |
| Diagnostics at rest | `ident` returned MWD1 on OS 1.42. `diag` returned address `1174409548` and 6,148 bytes. `log` returned MWDG v2 with START and BASE. `load` returned `unsupported` as expected. |
| Diagnostics during playback | `log` returned both records with nonce `4065466055`. The submitter confirmed that audio playback and the front panel continued to work normally throughout the read. |
| USB reconnect without power cycling | `log` returned both records with the same nonce `4065466055`. |
| DMA timer 0 at the first DIAG | The first log read after two power cycles returned `956024026` and `2945007399`. MWD1 latches the DMA timer 0 counter when the first DIAG initializes the log. The different values show that the counter was active by the first diagnostic read. |
| Restore official OS 1.42 | The submitter reported returning to stock without problems. |
