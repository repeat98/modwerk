# Digitakt II boot animation · 16 December 2026

## Private 0.3.1 release candidate

**Not tested on a unit.** Built from `dd339272ae80583e80b0b596a63d275dc4c9f619` after merging `171f1d2da`. The [candidate builder](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md#rehearse-the-release) used `--version 0.3.1` on a private copy. The installer remains on 0.3.0.

| OS 1.17 · label 2.0a | Identity |
| --- | --- |
| Image, 2,333,344 bytes | `e0b2e0cd0132a395e0b118d15b5d4a5c8985b06df52d9260cab6f3150d95e3d8` |
| Base package | `7747115eba41c483227c83c010275c09f96d943d33446ed4bc435f9465d943cd` |
| Linked controller | CRC32 `94259076`, 147,276 bytes |

### Edge cases

| Case | Check and result |
| --- | --- |
| A rehearsal uses a different version or build from Setup | Independently built with PATCH 1. The package matched byte for byte. The installer dry run reproduced the image. Both the controller string and USB word identified 0.3.1. Only MAIN differed from published 0.3.0. |
| Development features leak into a release | Layout 3 with 14 FX slots, no bundled engines, RAM boot or remote controls. The five packages from the BT01 record matched the unit's saved hash prefixes and had slots in this layout. Restoration remains untested on this image. |
| A restart ignores the setting or launches twice | Three fresh emulator processes shared one simulated +Drive. Each started the intro once. The scene list was original, Spiral, original. After switching back the selection screen matched the first one byte for byte. |
| A machine changes the installer output | Both linking paths matched for the base alone and separately with Elastic from `25f36ae6b`. Elastic is absent from the candidate. |

USB binding preflight passed. The test procedure passed steps 1 and 3. The SDK reported 1,175 cases executed and 93 skips, excluding unchanged builder parity tests. All 208 focused installer, linker and FX tests passed in the private copy. The emulator ran separately.

### Focused beta update from 0.3.0

**Hardware pending.** The [comparison and controller review](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md#choose-the-test-plan) support focused testing for this image. Reproduce before changing the installer pins with `node scripts/digitakt-ii-test-plan.mjs --from 7ee1aaf82b04 --stock /private/OS1.17.syx --candidate /private/new-candidate`.

- Published image `e40cbc271e497b5ee867486634b9d1a5589654e75f8a7aef0809cd4a8c5ba073`. The command reproduced that image and the exact 0.3.1 image and controller above. Only MAIN changed. Both sound-chip sections hash to `e7aeb4d59a9a4a231c77eeae4948ebafb5612a682bb6e3d46ad37df1b02c5ed8`.
- Both use layout 3, the same 14 slots and sends, shared runtime and machine includes. All 18 package identities matched (digest `b8729203e592d660006f06f98ac6ba7dc0ee93269c02de91f47a83ed257c6f9c`), as did the public package files and member download pin. Earlier per-effect measurements retain their original scope.
- Nine compiled controller sources differ. The setstore.h change only declares the new preference functions. The intro starts after mount, the menu and runtime rows expose the setting, and the set store recognizes a separate BOOT.MWB record. The boot read samples SETTINGS earlier and honors the existing restore skip. The set indexes, kit format and firmware recovery path are unchanged. The new sites enter the two intro hooks and the SRC grouping function in both selectors. The remaining changes cover version and comments. The fifteenth FX slot and trial heartbeat patch are development-only.
- [0.3.0 on USB](2026-12-12-digitakt-ii-isolated-usb.md) ran isolated notes for an hour with transport stopped. The [development playback runs](2026-12-12-digitakt-ii-endurance.md) measured individual workloads. Neither proves an uninterrupted sequencer hour or a calibrated headroom boundary. Both remain open for full qualification.

Use the [focused run](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md#focused-update) on the installed 0.3.1 controller. The owner performs the installation, power cycles and listening.

| Candidate check | Expected result | Status |
| --- | --- | --- |
| Startup and recovery | ORIGINAL on a clean start. Highlighting, NO and attempts during playback leave the choice alone. MODWERK after YES while stopped, ORIGINAL again after switching back. Observe animation and LEDs. SETTINGS skips restore once. The next normal start restores the set. | Not run |
| Saved set, Undo, SRC and recall | Compare hashes, switches, generation and kit assignments. Save and reload a scratch project. Check both SRC selectors and preserved machine types. | Not run |
| USB modes and Overbridge | Run section 1 on the installed image and compare with stock. | Not run |
| Busy playback and load | Record 15–20 minutes including A03 and pattern changes. Scan the recording. Require at least 100,000 observed cycles remaining with no bypass. Escalate a fault or uncertain measurement to full testing. | Not run |

## Earlier builds

Private OS 1.17 builds on the cumulative draft at `05daa1c1e`. No release binding changed.

| Build | Linked image SHA-256 | Controller CRC32 | Bytes |
| --- | --- | --- | --- |
| Development BA02 | `5ce350f58c27c1568590a82372e996edec40c21a19e27146d01f93630477351a` | `79d20395` | 154036 |
| Release configuration BA03 | `751b4cbcedfe8d7ee5ca345e65b6de750ddb5316c7880d328639f0b98eec8040` | `edc01cb7` | 147276 |

- Host tests passed for the intro and +Drive, empty menus and machine base. They cover a special boot, SETTINGS recovery, short, long, foreign and unreadable records, low free space and cuts before file operations in either direction. A kept module still restored at the same generation.
- Digikit panel emulation passed on both builds with no modules. Start with a blank formatted +Drive. Open SETTINGS > MODWERK > SETTINGS > BOOT ANIMATION, check ORIGINAL, select MODWERK with YES and exit with NO. Reopen to check the tick. Carry the written sectors over the same backing into a new emulator process. Select ORIGINAL and repeat. Both runs took the OS scene list, Spiral, then the OS list, with one intro launch and a working project screen on each boot. The two labels and ticks fit. The release menu works without REMOTE CTRL.
- BA02 and BA03 have no hardware evidence. The unit test below used the installed development layout.

## Hardware test on BT01

The connected Digitakt II ran [VR02](2026-12-13-digitakt-ii-fx-layout.md) with the optional fifteenth effects slot. The BA02 sound-chip section differed. A RAM boot replaces the controller only. To isolate the animation, I reproduced VR02 byte for byte, then applied the boot changes from `d267e1ae0` to that private source tree. No flash, project save or module Keep.

To reproduce the test tree, start with `a2371878a`, take `elekloader/base.json` and `elekloader/modwerk/{machines.c,machines-entry.s}` for Digitakt II from `f6037d206^`, and include the Verberation engine and module from `469b2b848`. Build with `--dev` and link with label VR02 before applying the change. Verify the baseline image SHA-256 below. Apply the Digitakt II base and test diff from `d267e1ae0`, rebuild and link with label BT01.

| Image | USB image SHA-256 | Controller CRC32 and bytes | RAM boot CRC32 |
| --- | --- | --- | --- |
| VR02 | `397c59f3abc0b742fe89508600c7c2f425b0c8ef783722bcb85e4bb42f972d68` | `8891122f` · 153060 | `1ba3aaa7` |
| BT01 | `3eeb7b3315c902e9e44a033941ae2f944c0e9472caa090a346cb0ea26a5efd56` | `3f335117` · 154716 | `73db1add` |

### Software and emulator

- USB binding preflight passed. All sections except MAIN matched VR02 byte for byte, including sound-chip section 7.
- The procedure on `d267e1ae0` with the BT01 package passed the SDK checks and build identification. It ran 1,165 tests with 91 skips, excluding unchanged builder parity tests. The private test tree passed 47 focused checks. The procedure has no Digitakt II hardware driver. The USB checks below used `dt2_link.py` separately.
- Three fresh panel emulator runs with the same simulated +Drive selected the OS scene list, Spiral and the OS list, with one intro launch each.

### Edge cases on the unit

| Case | Risk | Test | Result |
| --- | --- | --- | --- |
| First boot with five saved modules | A new row could hide the default | RAM boot BT01, open SETTINGS > MODWERK > SETTINGS > BOOT ANIMATION | Pass. ORIGINAL checked. DOWN alone kept it checked. |
| Opt in | A displayed change might not survive restart | Press YES on MODWERK, exit with NO, RAM boot BT01 again and reopen | Pass. MODWERK checked after restart. |
| Switch back | The stored preference might stay on | Press YES on ORIGINAL, exit, RAM boot BT01 a third time and reopen | Pass. The screen matched the first capture byte for byte. |
| Restore the original build | Files or the running set could change | RAM boot the verified VR02 image and compare inventory and loader state | Pass. All four boots restored five live modules, the same IDs, switches and saved hash prefixes at generation 171. VR02 returned to the starting loader state with nothing staged. |
| Cold power cycle and recovery key | A RAM restart cannot establish cold-start behavior | Repeat both selections and the SETTINGS recovery start on an installed candidate | Not run. The installed firmware stayed unchanged. |

| First BT01 boot and after switching back | Second BT01 boot |
| --- | --- |
| ![Original selected on the DT2](../media/startup/dt2-original.png) | ![Modwerk selected on the DT2](../media/startup/dt2-modwerk.png) |

**Tested on a unit** with BT01 in RAM. The menu and persistence across RAM restarts passed. The preference was left on ORIGINAL. VR02 always plays Spiral and ignores this preference.

**Panel observation** remains unconfirmed. USB captured the menu after startup. The intro and LEDs require a viewer at the unit. Audio, Overbridge, soak and other [release tests](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) remain open.
