# Syntakt MWT1 development probe

Private OS 1.42 build, 4 December 2026. The build uses the same resident MAIN reservation as the earlier base and admits the exact bundled tick probe. [Test steps](../../sdk/machines/syntakt/KEEP.md#testing-mwt1-on-a-unit)

| Item | Exact build |
| --- | --- |
| MWT1 SysEx SHA-256 | `ebb604565f9265a36e7cd234f406bc3773c237a16926ebd7aab09bb50902e001` |
| Resident identity SHA-256 | `be44deebded7d58b50e85166da9a8cb786525592a60677c46cc539988d17d46e` |
| Probe package SHA-256 | `d5598b112b3bcaaa153aabee22c7baadc74831fa8bd8163feca6cf9d1ecff0f7` |
| Toolchain | [Windows ColdFire GCC 13.2.0 and binutils 2.40](https://github.com/iratahack/m68k-elf-gcc/releases/tag/v13.2.0_latest) |
| Linked image | 7 guarded stock sites, 27,800 bytes appended, 24,524 bytes free in the resident 64 KiB |
| Container | 1,967,984 bytes, 7,119 bytes of in-place depack margin, 129,168 bytes of upgrade headroom |

| Check | Result |
| --- | --- |
| Stock router and USB response | Linked ColdFire code answered with MWT1 over USB, passed DIN through and refused a trial when the stock transport reported playback |
| Admission, Trial and Undo | Altered module bytes were refused. The pinned module advanced its tick counter on trial. Undo restored the previous runtime, with zero eMMC writes |
| Keep and restore | The linked image wrote the payload at `0x02400000` and the commit sector at `0x02bffe00` on simulated eMMC. A fresh boot restored generation 1 and ran the probe again, with zero boot writes |
| Stock samples | Five linked-image checks passed, including all 64 slots filled, failed reads and the stock AUDIO receiver |
| Host checks | The +Drive and shared loader fixture passed. The Syntakt, shared SysEx and Model:Cycles link tests passed 21 cases. The probe CLI passed TypeScript checking |
| General SDK procedure | Stopped in the SDK preflight because its reviewed Octatrack rebuilds require GCC 16. The exact Syntakt image passed the targeted checks above |

## Physical Syntakt results reported on 7 December 2026

The submitter ran the exact MWT1 build and bundled probe named above over USB MIDI. `keepPending` stayed false in every reported reading.

| Case | How run | Result |
| --- | --- | --- |
| Empty reservation | Run `status` before uploading the probe | Pass. MWT1 reported `phase: normal`, `restore: 1`, generation 0 and zero ticks. |
| USB load, execution and Undo | Run `trial` and let it undo automatically | Pass. The CLI reported 14 UI ticks during the trial and a completed Undo. The returned status showed generation 0 and 21 cumulative ticks. |
| Keep on the +Drive | Run `keep` for the same probe | Pass. The command returned generation 1 and 26 cumulative ticks. |
| Restore and execute the kept probe | Restart the Syntakt and run `status` twice | Pass. Both reads showed `phase: normal`, `restore: 0` and generation 1. The counter rose from 456 to 1,022 after boot. |
| Save and restore an empty set | Check the active probe at generation 1, run `clear`, then restart and read status twice | Pass. Clear saved generation 2 and reported 8,912 cumulative ticks before restart. Both reads after boot showed `phase: normal`, `restore: 0`, generation 2 and zero ticks. |
| Stock project and sample playback after Clear | Reload the test project and replay the pattern and samples after Clear and restart | Pass as reported by the submitter. They manually confirmed normal playback from stock sample slot 64 on their Syntakt. |

Hardware tests of torn writes and slot fallback were outside this run. The emulator and simulated-sector results above cover those paths.
