# Saving a Syntakt module set on the +Drive

## The Synfact reference

Synfact stages its SMZ4 bank through `/mods-stage`, a virtual object in the Elektron Data protocol. Its storage code chooses the inactive eMMC slot, checks the complete bank and publishes a record with its length and generation. If an attempted start fails to reach a healthy UI, the earlier good bank remains available. The [pinned Synfact storage guide](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/STORAGE.md) describes the format and the original area research. The pinned core targets OS 1.42 and declares GPL-2.0-or-later. The Modwerk base guide requires file-level provenance and licence review before importing source.

The pinned `safe-storage` and `hzfs-storage` fixtures both pass with native 32-bit Clang and simulated storage. They cover failed writes, rollback, corrupt metadata and stock sample slot 64. Those results are for Synfact's implementation.

## +Drive map for Syntakt OS 1.42

The map covers the stock sample area and the adjacent Modwerk reservation. Offsets count bytes from the start of the eMMC and ranges exclude the end offset. The eMMC sector size is 512 bytes. See the [stock sample layout research](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/STORAGE.md#emmc-reservation) and the [Modwerk adapter bounds](../../syntakt/core/plusdrive.h).

| Area | Start | End (exclusive) | Size |
| --- | --- | --- | --- |
| Stock sample slots 1–64 | `0x00400000` | `0x02400000` | 32 MiB (512 KiB per slot) |
| Modwerk saved-set slot A | `0x02400000` | `0x02c00000` | 8 MiB |
| Modwerk saved-set slot B | `0x02c00000` | `0x03400000` | 8 MiB |

Stock sample slot 64 occupies `[0x02380000, 0x02400000)`. A tester confirmed playback from this slot on the unit after Clear and restart. [Unit record](../../../docs/verification/2026-12-04-syntakt-module-probe.md#physical-syntakt-results-reported-on-7-december-2026)

| Modwerk slot | Physical payload range (end exclusive) | Unused sector starts at | Commit sector starts at |
| --- | --- | --- | --- |
| A | `[0x02400000, 0x02bffc00)` | `0x02bffc00` | `0x02bffe00` |
| B | `[0x02c00000, 0x033ffc00)` | `0x033ffc00` | `0x033ffe00` |

Both slots hold Modwerk MWST sets and use Modwerk commit records. The physical payload ceiling is 8,387,584 bytes per slot. The [shared Modwerk saved-set capacity](../../../src/engine/elekloader/upload-wire.ts) also applies. The adapter allows saved-set I/O only within the 16 MiB reservation. Other +Drive regions and OS versions remain outside this map.

The commit sector starts with `MWPD`, then version 1, generation and exact file length as big-endian 32-bit words. Next are the SHA-256 of the entire MWST, including its assigned generation, and the SHA-256 of the preceding 48 bytes of the commit record. A torn record or a payload that no longer matches cannot select a bank.

## The Modwerk contract

- **Trial and Undo.** The shared [runtime loader](../../runtime/loader/README.md#several-modules-at-once) admits the whole requested change and retains the prior generation. A trial and its rollback stay in RAM.
- **Keep.** Save the exact module set admitted by the current trial, bound to its Modwerk base and set identity. Use the existing [MWST saved-set format](../../../src/engine/elekloader/card-set.ts) for the MWRM packages. Keep sends no second package set and commits only after the stored bytes and digest read back correctly.
- **Recovery.** Store the complete candidate in the inactive slot. `Keep` reads both Modwerk commit sectors before selecting its target and stops on a read error. The last verified set remains available until the candidate and its generation record are durable. At boot, validate the newest whole compatible set and fall back to the prior one on a failed or incomplete restore.

The [storage implementation](../../syntakt/core/plusdrive.c) checks the admitted trial's MWS1 digest, streams the payload through bounded scratch and publishes the commit only after readback. A retry of an already committed Keep returns its generation without writing again. The [OS 1.42 adapter](../../syntakt/core/plusdrive-native.c) checks card readiness, capacity and sector bounds before calling stock eMMC I/O.

The [module service](../../syntakt/core/module-store.c) connects the shared MWUP controller and whole-set loader to the adapter. It builds a complete MWST from the admitted delta and the last kept set. The shared loader retains its previous generation until the disk commit is confirmed. An unreadable commit result keeps the trial available for the same Keep retry and prevents Undo from advertising a previous set that disagrees with the +Drive. After boot, the same loader admits the saved packages as one set and tries the older bank only after the failed admission has left the runtime empty. The generation that actually restored becomes the next Keep's baseline.

The OS 1.42 `MWT1` development image binds the service to the stock UI task and eMMC. Its code, 2 KiB loader pool and three 1 KiB workspaces fit inside the already verified 64 KiB MAIN reservation. The development variant admits the exact bundled tick probe by package SHA-256. Its only effect is to advance a diagnostic counter. The variant's 32 KiB staging ceiling stays inside the stock reset's BSS clear. The stock-write, linked copier, in-place depack and 2 MiB container guards still apply. Base firmware updates use their own [boot-slot design](../../../docs/OCTATRACK_TWO_SLOT_BASE.md).

## Qualification

Run `python -B sdk/tests/test_syntakt_plusdrive.py -v` with a host C compiler. It exercises the actual SysEx command payloads, upload controller, loader and storage adapter with simulated sectors. Cases include incomplete frames, Trial and Undo, torn payload and metadata writes, corrupt readback, lost acknowledgements, retained modules, removal and fallback when the loader rejects the newest bank.

## Testing MWT1 on a unit

Use the private build whose JSON report accompanies its SysEx and `syntakt-module-probe.mwrm`. Back up the instrument and keep official OS 1.42 and the documented [MIDI DIN recovery path](README.md#flash-and-recover) available. Install the private SysEx with Transfer, then close Transfer and select USB MIDI on the Syntakt. Start with the sequencer stopped. [Exact image and offline results](../../../docs/verification/2026-12-04-syntakt-module-probe.md)

From the repository, give each command the directory holding all three private files:

```powershell
$build = '.local/mwt1-build'
node scripts/syntakt-module-probe.ts status $build
node scripts/syntakt-module-probe.ts trial $build
node scripts/syntakt-module-probe.ts keep $build
```

1. `status` should report `MWT1`, phase `normal` and `restore: 1` on a fresh reservation. The CLI checks the resident base SHA-256 before issuing any upload request.
2. `trial` should report a rising UI tick counter, Undo automatically and return to `normal` with the same `keptGeneration`. This is the first test to run on the unit.
3. Run `keep` only when ready to test persistence. On the first save it should report `keptGeneration: 1`. Power-cycle the unit, then run `status` twice. Expect `restore: 0`, the same generation and a counter advancing again.
4. `clear` explicitly keeps an empty set. Power-cycle and check that the generation remains saved and the probe counter stays at zero. Check stock samples (including slot 64) and projects before and after the test. The scope of this build is the module lifecycle and +Drive persistence pilot.
