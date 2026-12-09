# Syntakt MWH1 MAIN event probe

Private OS 1.42 build, 9 December 2026. [Build and unit procedure](../../sdk/syntakt/core/README.md#mwh1-main-events)

| Item | Exact build |
| --- | --- |
| MWH1 SysEx SHA-256 | `486de2b162a2cc78f2c69dd061b7819deaddc894eb2721bf9ae0c4a59a7e9c26` |
| Resident identity SHA-256 | `65a7fc010a87c2dbd20ce97e6a8335b12a51ad44f2bc29a187ad46a96c6e2aeb` |
| UI probe MWRM SHA-256 | `78dca5bc5eb614cd08c034153f7238337045864fe2a365572e98cc286fb6c148` |
| Toolchain | [Windows ColdFire GCC 13.2.0 and binutils 2.40](https://github.com/iratahack/m68k-elf-gcc/releases/tag/v13.2.0_latest) |
| Linked image | 11 guarded stock sites, 22,620 bytes free in resident MAIN DDR |
| Container | 1,969,072 bytes, 6,338 bytes of in-place depack margin, 128,080 bytes of upgrade headroom |

| Case | How run | Result |
| --- | --- | --- |
| Tick and draw | Upload the probe over simulated USB and drive the linked stock sites | Pass. Tick advances the counter and draw runs after the stock call. |
| Key and encoder | Drive both guarded sites with an unclaimed input and a synthetic input the probe consumes | Pass. Stock handles unclaimed input and a consumed input returns before stock. |
| SETTINGS | Run the linked menu hook with simulated native allocation, construction and insertion | Pass. The menu gets one base-owned row after the probe subscribes and its selection dispatches the event. |
| Undo with menu open | Retain the native selection callback, Undo the RAM trial and then call it and the stock UI sites | Pass. Module callbacks stop, no second row is inserted, and the trial and Undo write zero eMMC sectors. |
| Stock PCM path | Run five linked sender and AUDIO parser cases, including all 64 slots filled and a failed PCM read | Pass in Unicorn. The base still verifies all other sections against the stock container. |
| Host checks | Run the Syntakt USB/Status and linker tests, the +Drive host fixture, TypeScript and ESLint | Pass. |
| Physical UI and audio | Run `try-ui` on MWH1, select MODWERK, Undo, reopen SETTINGS and play a pattern | Not run. Pending a physical Syntakt test of this build. |
