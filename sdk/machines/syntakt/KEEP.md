# Saving a Syntakt module set on the +Drive

## The Synfact reference

Synfact stages its SMZ4 bank through `/mods-stage`, a virtual object in the Elektron Data protocol. Its storage code chooses the inactive eMMC slot, checks the complete bank and publishes a record with its length and generation. If an attempted start fails to reach a healthy UI, the earlier good bank remains available. The [pinned Synfact storage guide](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/STORAGE.md) describes the format and the original area research. The pinned core targets OS 1.42 and declares GPL-2.0-or-later. The Modwerk base guide requires file-level provenance and licence review before importing source.

## +Drive map for Syntakt OS 1.42

Offsets count bytes from the start of the eMMC and ranges exclude the end offset. The sector size is 512 bytes. The stock allocations use the Synfact storage research for OS 1.41 and were checked against stock OS 1.42 MAIN. The Modwerk allocations come from the [adapter bounds](../../syntakt/core/plusdrive.h).

| Area | Start | End (exclusive) | Contents |
| --- | --- | --- | --- |
| Stock +Drive superblock sector | `0x00000000` | `0x00000200` | 8-byte record in LBA 0, with sector padding |
| Gap after the superblock | `0x00000200` | `0x00100000` | No stock use identified |
| Stock allocation bitmap sector | `0x00100000` | `0x00100200` | 16 bytes for projects and 256 bytes for Sounds in LBA `0x800`, with sector padding |
| Gap after the allocation bitmaps | `0x00100200` | `0x00200000` | No stock use identified |
| Stock Sound banks | `0x00200000` | `0x00400000` | 8 banks of 256 Sounds, 1 KiB per slot |
| Stock sample slots 1–64 | `0x00400000` | `0x02400000` | 32 MiB (512 KiB per slot) |
| Modwerk saved-set slot A | `0x02400000` | `0x02c00000` | 8 MiB |
| Modwerk saved-set slot B | `0x02c00000` | `0x03400000` | 8 MiB |
| Gap after the Modwerk reservation | `0x03400000` | `0x0f400000` | 192 MiB with no stock use identified |
| Stock saved state, copy A | `0x0f400000` | `0x0f800000` | 4 MiB window, `0x3e6714` bytes for the `COKI` image |
| Stock saved state, copy B | `0x0f800000` | `0x0fc00000` | 4 MiB window, same format as copy A |
| Stock temporary project | `0x0fc00000` | `0x10000000` | 4 MiB, internal project index `0x80` |
| Stock saved projects 1–128 | `0x10000000` | `0x30000000` | 128 slots of 4 MiB, `0x3e6604` bytes per serialized project |
| Gap after the stock projects | `0x30000000` | End of eMMC | Starts at LBA `0x180000`, beyond the stock MmcFs write limit |

The gap rows record where the OS 1.41 research found no stock access, with the adjoining allocations and the MmcFs write limit checked in OS 1.42. Their contents and availability for future writes have not been verified on hardware. The high gap ends at the card's reported capacity. A card reporting `0x3a4000` sectors (1,864 MiB) ends at byte `0x74800000`, leaving 1,096 MiB beyond the stock projects. Sector padding and trailing space inside the stock saved-state and project slots remain part of those allocations.

Stock project `N` starts at `0x10000000 + (N - 1) × 0x00400000`. Project 1 starts at `0x10000000` and project 128 starts at `0x2fc00000`. The two `COKI` copies hold the machine's saved state, including the serialized active project.

The OS 1.42 MAIN checks used the superblock and bitmap writers at `0x40111704` and `0x40111786`, the Sound and sample slot calculations at `0x40110c3a` and `0x401132ec`, the project slot calculation at `0x40110746`, the project transfer route at `0x400b7670`, and the MmcFs write limit at `0x40111628`. The saved-state writer at `0x400bd570` takes its two eMMC destinations from the LBA table at `0x401c149c`.

Stock sample slot 64 occupies `[0x02380000, 0x02400000)`. A tester confirmed playback from this slot on the unit after Clear and restart. [Unit record](../../../docs/verification/2026-12-04-syntakt-module-probe.md#physical-syntakt-results-reported-on-7-december-2026)

| Modwerk slot | Physical payload range (end exclusive) | Unused sector starts at | Commit sector starts at |
| --- | --- | --- | --- |
| A | `[0x02400000, 0x02bffc00)` | `0x02bffc00` | `0x02bffe00` |
| B | `[0x02c00000, 0x033ffc00)` | `0x033ffc00` | `0x033ffe00` |

Both slots hold Modwerk MWST sets and use Modwerk commit records. The physical payload ceiling is 8,387,584 bytes per slot. The [shared Modwerk saved-set capacity](../../../src/engine/elekloader/upload-wire.ts) also applies. The adapter allows saved-set I/O only within the 16 MiB reservation.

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
