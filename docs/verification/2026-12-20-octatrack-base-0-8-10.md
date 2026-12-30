# Octatrack 0.8.10 cumulative draft, 20 December 2026

All 22 saved modules returned on the bench. USB Audio stayed active through a timed trial on macOS after a Microsoft descriptor request. A Windows sync and a cold start with no USB cable are still open.

## Comparison with 0.8.9

OS 1.40C, layout off. This build combines `main` at `d9f2d1809` and `base/octatrack-next` at `54a559a17` with the two changes below.

| Build | Base identity | SHA-256 of the entire .bin |
| --- | --- | --- |
| 0.8.9 | `d1255bc3df8791f4f2327f03e5d374700df6206d6c44226f0cae9932a681ba7a` | `17bf9c93cabcfe64d8fa3b59b39c0f35924a4ca2999558880ec23cc775d898bd` |
| 0.8.10 | `0541c8f4461502acedbe176a92a829a436faf1fed78438400ea1d61892ae4e6d` | `770b3beda0dbf42e9fcf3ced1938aeb6a1c14d9fc64e7eaf3f6b07597b470192` |

- [USB Audio](2026-12-20-octatrack-usb-audio-order.md) uses the ascending interface order on the next composition after a nonempty Microsoft OS 2.0 descriptor request. Other hosts retain the order for older ALSA. A bus reset keeps the hint, loss of bus power clears it. Windows may cache the descriptors and omit the request.
- [Startup](2026-12-20-octatrack-restore-idle.md) wakes the engine every half second while restore or the following project read is due. The existing card gate still decides when work can run. The two linked records cover separate development builds.
- [jonathanwardle1992-beep’s contribution in #3060](https://github.com/repeat98/modwerk/pull/3060) carries the Flex slot list, AED selection and opt-in retrigger handling for native Flex machines. The two USB Audio recipes track the changed events header. Rebinding the five packages changed only their required base.
- The first fully linked build exceeded the container limit by 116 bytes. The existing `MW_PAGE_SIZE` optimization now covers the refusal, update and sync drawing functions. The limits and audio code are unchanged.

`Octatrack base 0.8.10: 851,472 of 851,712 container bytes, 240 free; +72 since 0.8.9 (largest layout off; MAIN 1,365,841 of 1,572,864)`

The browser and native builders agreed byte for byte. The bootloader copy matched, BIN and SYX carried the same OS, and the changes were confined to declared sites. Candidate package SHA-256 `dd5431a9b33771a9f94034d6b59275b1ca898ed1aeabc10cc1f80e84d947ddda`. All 19 focused host tests passed, including idle restore, card handling, status keys, 128 effect IDs, USB profiles and descriptor order.

## Exact candidate on the owner's Octatrack

The bench is documented as MKII. IDENTIFY reported OCTATRACK 1.40C. The native bridge ran on macOS.

1. Recorded the inventory and restore results on 0.8.9. One project effect outside the installed set already had a missing-module warning.
2. RAM booted 0.8.10. All 22 modules loaded without refusals. The IDs and individual results matched.
3. Requested the Microsoft descriptor set from macOS and received 178 bytes including WinUSB. Tried USB Audio 0.4.3-experimental Main stereo (`545904a44e870bc8f441230012eb6e6bdc518c4720740ad42961bb18f09451e2`). Interfaces appeared in order 0 through 5. MIDI and audio drivers attached. USB settled in 2.5 seconds and the trial stayed active for 27 seconds. The bridge reported no crash, stall, freeze or skipped track.
4. Undo returned to the original set. USB settled in 2.5 seconds, with two reconnects across the trial and Undo, neither forced. RAM booted 0.8.9 again. All 22 IDs, restore results and the existing warning matched the baseline. No flash, Keep, project edit or save.

## Before promotion

Full testing applies because USB and engine scheduling changed. The owner should complete the remaining procedure on this exact build.

- Check Chrome and Edge on Windows with both fresh and cached driver state. Record whether the Microsoft request arrived before sync, verify reconnect, Keep and persistence, then check audio, MIDI, profile changes and removal. Repeat on older Linux and check the default order.
- Cold start without USB, once normally and once with playback or card access delaying restore beyond ten seconds. Stop and verify effects, menus and project settings. Check the next boot and interrupted saves.
- Exercise the Flex window, slot choice, AED, track changes and retrigger behaviour. Check refusal, update and sync screens for redraw problems.
- Finish the emulator pass, full compatible package trials, playback and recording, load checks, soak and recovery. Confirm the original inventory and base again afterward.
