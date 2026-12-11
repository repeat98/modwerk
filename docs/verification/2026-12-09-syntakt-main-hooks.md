# Syntakt MAIN event probes

Private OS 1.42 builds. [Build and unit procedure](../../sdk/syntakt/core/README.md#mwh3-main-events)

## MWH1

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
| Physical UI and Undo | Run `try-ui` on MWH1 and look for MODWERK in SETTINGS | The developer reported 621 trial ticks, with draw, key and encoder all true. MODWERK was absent and both SETTINGS flags stayed false. Undo completed with kept generation 0 and no pending Keep. Audio playback and stock recovery were not reported for this run. |

## MWH2

Stock can construct SETTINGS before the first UI tick and before a USB trial subscribes. MWH2 inserts the row during stock construction. The menu owns the row, and its base callback looks up the current subscribers when selected.

| Item | Exact build |
| --- | --- |
| MWH2 SysEx SHA-256 | `42a1d34c5541a2989f7f9196a737277bff3e6bc3ba5190801bb8f800b33412cd` |
| Resident identity SHA-256 | `1636830bfa26d58ba166fb9d18a6882603f70c0ea729e364bb470042da492751` |
| UI probe MWRM SHA-256 | `d3c45f81e4017361b9c7af04e1f4d28734eb0e625ffc9d6e3b1f5cd98c728c9a` |
| Toolchain | [Windows ColdFire GCC 13.2.0 and binutils 2.40](https://github.com/iratahack/m68k-elf-gcc/releases/tag/v13.2.0_latest) |
| Linked image | 11 guarded stock sites, 22,588 bytes free in resident MAIN DDR |
| Container | 1,969,088 bytes, 6,320 bytes of in-place depack margin, 128,064 bytes of upgrade headroom |

| Case | How run | Result |
| --- | --- | --- |
| SETTINGS construction | Run the linked stock hook before the first tick with simulated native allocation, construction, label and insertion calls | The fixture observed row insertion and the MODWERK string argument. It intercepted the call at the configured address and missed that it was inside a different stock routine. |
| SETTINGS selection and Undo | Invoke the same menu callback before Trial, during Trial and after Undo | Pass. Only the live probe sees selection. Undo leaves the existing row safe and writes zero eMMC sectors. |
| Tick, draw, key and encoder | Run the linked USB trial and exercise the stock sites with and without a live subscriber | Pass. The tick counter advances, stock draws first, and only consumed inputs bypass stock. |
| Stock PCM path | Run five linked sender and AUDIO parser cases, including all 64 slots filled and a failed PCM read | Pass in Unicorn. The base still verifies all other sections against the stock container. |
| Host checks | Run Syntakt USB/Status and linker tests, the +Drive host fixture, TypeScript and ESLint | Pass. |
| Physical SETTINGS navigation | Open SETTINGS and scroll down | Failed. The developer reported that the Syntakt froze at SYSTEM and stopped responding to menu input. |

## MWH3

The MWH2 label callback jumped into a stock string routine at `0x401bf082` without its stack frame. MWH3 calls the OS 1.42 C-string constructor at `0x401bf31e`.

| Item | Exact build |
| --- | --- |
| MWH3 SysEx SHA-256 | `d533225980bddc217496ef5cd2322bb26bad0c89aa59ca7e2cad253800a25b3e` |
| Resident identity SHA-256 | `417d90a79be6b367afeece245460206a62b7fe87cc4816eb03be2deefd25e019` |
| UI probe MWRM SHA-256 | `d3c45f81e4017361b9c7af04e1f4d28734eb0e625ffc9d6e3b1f5cd98c728c9a` |
| Toolchain | [Windows ColdFire GCC 13.2.0 and binutils 2.40](https://github.com/iratahack/m68k-elf-gcc/releases/tag/v13.2.0_latest) |
| Linked image | 11 guarded stock sites, 22,588 bytes free in resident MAIN DDR |
| Container | 1,969,088 bytes, 6,319 bytes of in-place depack margin, 128,064 bytes of upgrade headroom |

| Case | How run | Result |
| --- | --- | --- |
| Regression on the exact MWH2 SysEx | Read the row label from the unpacked MAIN image with the updated fixture | Failed during the label callback. The stock string allocation code received invalid arguments. |
| Label construction | Run the linked stock menu-item constructor and stock string path, supply allocation storage, and read the resulting string before Trial, during Trial and after Undo | Pass on MWH3. The native object contains a seven-byte MODWERK label at each point. |
| SETTINGS selection and Undo | Invoke the native item's selection callback before Trial, during Trial and after Undo | Pass. Only the live probe receives selection, the row survives Undo, and the trial writes zero eMMC sectors. |
| UI hooks and stock PCM | Exercise tick, draw and input dispatch during USB Trial and replay the five linked stock sample-stream checks | Pass in Unicorn. |
| Host checks | Run Syntakt USB/Status and linker tests, TypeScript, ESLint and the docs check | Pass. |
| Physical UI and SETTINGS after Undo | Run `node scripts/syntakt-module-probe.ts try-ui .local/mwh3-final`, select MODWERK, and check SETTINGS after the automatic Undo | Pass on a Syntakt. The trial ran for 624 UI ticks. Draw, key, encoder, SETTINGS construction and SETTINGS selection all reported true. After Undo, MWH3 reported `restore: 1`, `keptGeneration: 0`, `ticks: 629` and `keepPending: false`. SETTINGS still responded. |
| Physical audio after Undo | Play a pattern on MWH3 after the UI trial | Pass on a Syntakt. The developer confirmed that the pattern sounded normal after Undo. |
| Stock recovery from MWH3 | Reinstall the official OS 1.42 SysEx and verify startup and playback | Pass on a Syntakt. The developer restored official OS 1.42 and confirmed normal startup and playback. |

## MWH4

MWH4 requests a stock redraw when the last tick subscriber leaves the live
set. The Panel Activity investigation found that MWH4 passes the controller
first to the draw callback. The MWH4 probe only reads the API argument, so
its hardware dispatch flags did not detect the swapped pointers.

| Item | Exact build |
| --- | --- |
| Firmware source revision | `b49080afa319b5bf9a512dc6ced580e9ed33ad20` |
| MWH4 SysEx SHA-256 | `918126da4bfccc15f56ea18dff2e2d27557aec1da1428a28954f332d8e16ebad` |
| UI probe MWRM SHA-256 | `d3c45f81e4017361b9c7af04e1f4d28734eb0e625ffc9d6e3b1f5cd98c728c9a` |

The submitter ran the private MWH4 build on a Syntakt over Windows USB MIDI on
11 December 2026.

| Case | Result |
| --- | --- |
| Before Trial | `status` reported MWH4, phase `normal`, generation 0 and zero ticks. The MODWERK row was already built. |
| MAIN Trial and Undo | Pass on the unit. Trial ran for 623 UI ticks. Draw, key, encoder, SETTINGS construction and SETTINGS selection all reported `true`. After automatic Undo, the probe reported `restore: 1`, `keptGeneration: 0`, `ticks: 628` and `keepPending: false`. |
| UI and audio after Undo | The submitter reported no issues during the post-Undo check. |
| Stock recovery from MWH4 | The submitter reported returning to official OS 1.42 without problems. |
| Draw argument order and redraw request | The linked harness verified the redraw request on Undo and Clear. The original fixture supplied the stock arguments in reverse order. A replay from the actual stock call site confirmed that MWH4 swaps the callback pointers and MWH3 passes the bitmap first. The physical probe leaves the stock pixels untouched. |
