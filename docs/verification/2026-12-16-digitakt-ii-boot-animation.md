# Digitakt II boot animation · 16 December 2026

Private OS 1.17 builds on the cumulative draft at `05daa1c1e`. No release binding changed.

| Build | Linked image SHA-256 | Controller CRC32 | Bytes |
| --- | --- | --- | --- |
| Development BA02 | `5ce350f58c27c1568590a82372e996edec40c21a19e27146d01f93630477351a` | `79d20395` | 154036 |
| Release configuration BA03 | `751b4cbcedfe8d7ee5ca345e65b6de750ddb5316c7880d328639f0b98eec8040` | `edc01cb7` | 147276 |

- Host tests passed for the intro and +Drive, empty menus and machine base. They cover a special boot, SETTINGS recovery, short, long, foreign and unreadable records, low free space and cuts before file operations in either direction. A kept module still restored at the same generation.
- Digikit panel emulation passed on both builds with no modules. Start with a blank formatted +Drive. Open SETTINGS > MODWERK > SETTINGS > BOOT ANIMATION, check ORIGINAL, select MODWERK with YES and exit with NO. Reopen to check the tick. Carry the written sectors over the same backing into a new emulator process. Select ORIGINAL and repeat. Both runs took the OS scene list, Spiral, then the OS list, with one intro launch and a working project screen on each boot. The two labels and ticks fit. The release menu works without REMOTE CTRL.
- On a unit, neither candidate has been tested. Repeat those steps after installation on a matching controller and sound chip. Check the lights, audio and USB, verify the kept modules after each power cycle, try the SETTINGS recovery start and complete the [release tests](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md).
