# Returning processors: submitter's MKII,29 November2026

The exact current Base RAM-booted and completed an acknowledged30-minute
trial/Undo. The owner confirmed stereo audio with both FX slots on T1/T5,
native XVOL and project save/reload of M/S plus its scene capture. A USB Audio
teardown exposed a separate native test-client reconnect gap; the host-only
fix passed a physical recheck. No firmware changed for that fix.

**Tested on a unit:** Base
`aa4481c375da757b2a81a2bff774a54f90bb75a9cdda8f13221d2d947b4c2ed4`,
the submitter's Octatrack MKII, direct USB. Firmware file SHA256:
`6723836ba3fb054268266c303e92dd5097961b96b9eec62fa8b51048cfa4b4ed`.
RAM-booted MAIN SHA256:
`102eafddec3ea414c874081a1fac6dc70af747c594d7a1976d4fc43e23950290`.
Compiled SDK268678af; generated size metadata/checks at4d88f56a9.
M/S package remains byte-identical
`cdcb3a5110ce045fa718b9ca55815da22a65e4b68e5b9ab34ea7f9781bfc3b69`;
Apply Scene remains236231aaaf2914ed4a4932eda74c455f834d9e0791c0833addd5589b31d23869.
No Keep, adoption of a foreign card set or cost-table write was sent. The
subsequent owner-authorized native CF flash/restoration sequence is recorded
below; the earlier RAM trials did not write firmware.

The USB Undo confirmation client tested during this session is separate host
work and is being split into its own fix proposal. Its historical results below
remain attributed to that client; it is not part of the processor Base change.
The 0.8.5 integration is size-blocked and has not run on a unit.

## Starting set and RAM boot

Before boot, read-only checks matched the exact original Baseeb667962 and
ten-module seta60599b1c33a724cc71e42e26c1a429ead7c351f5c1ad13ff5a646e45ef493cd,
including all ten live IDs/layouts. The cached USB registry showed a direct
controller-to-Octatrack path, no hub. The official SDK boot staged this
candidate's MAIN.raw, then acknowledged the exactaa448 identity.

Current cumulative release behavior restored nine compatible original packages
automatically. The older Base-bound USB Audio layout8 was left out with
restore refusal258, as designed. This is not yesterday's empty-twin baseline.
The exact current RAM baseline is
`508a0071304b73ee8830dda8d8458f90d29d6736ba573833cdb216f207f7e4fd`.
The card's original set is retained until a Keep by the restore implementation;
no Keep was sent. After the later official-OS/original-Base CF restorations,
an independent read matched the original Base, whole-set digest and all ten
original live IDs/layouts/names, including USB Audio layout8.

The new compact encoder packs the internal.run stream. `build_core.py` builds
MAIN.raw from that already packed stream; the uploaded hash above is that
MAIN, so the observed RAM boot did exercise its.run unpacker. The same exact
container subsequently started after a native CF flash and an owner-performed
power-off restart. These are observations on this unit/build; native/browser
parity and bootloader-copy proofs do not guarantee startup or recovery on
other units or after every failure.

## Actual trials

1. Twenty-second M/S + Apply Scene trial alongside the nine restored originals:
   official Undo acknowledged, upload exit5ms, normal generation2. Independent
   read matched the exact RAM baseline and M/S absent.
2. The first long attempt was interrupted by the owner's reported accidental
   five-second USB unplug at about25minutes. The retained host then could not
   confirm ENTER because the publication identity had changed. Independent
   read verified M/S absent and the exact baseline; official status was normal
   generation4. This attempt is inconclusive, not a30-minute pass. No persistent
   M/S work remained and no recovery command or new RAM boot was needed.
3. The explicitly authorized retry retained the trial for
   **1800.003731875seconds**, then the owned driver's scheduled SIGINT invoked
   official hold/Undo. Undo acknowledged, upload exit5ms, normal generation6.
   Independent read verified the same Base, M/S absent and the exact baseline.
   Zero refusals were logged in this long run. Trial-retention time is not
   continuous audio-playing time: playback stopped for the save/reload check
   and the owner was subsequently asked to resume it.
4. A separate180second trial loaded current validated packages for all ten
   usual module names plus M/S, eleven live entries, USB Audio layout10.
   These are not all the exact original package bytes. The stock CLI lost its
   final reply during USB Audio teardown. Independent reads verified the same
   Base and exact nine-module baseline, with M/S and temporary USB Audio gone.
   This first whole-set attempt is removal evidence, not an acknowledged Undo.
5. The host-only correction was checked with38 focused tests and a20second
   repeat of that exact eleven-package set. After USB reconfiguration a fresh
   SDK HELLO identified the exact owned recovery, including its transaction,
   capacity, generation and offer length. The SDK adopted only that matching
   retirement, completed acknowledged rollback, left upload mode and verified
   the original module-set digest. CLI exit0, normal generation16; a separate
   read again verified the baseline and both temporary modules absent.

The client correction never uses the failed connection again, never stages or
Keeps during reconciliation and refuses a different Base, transaction,
generation, length or module set. It does not change the original failed runs
into passes. Earlier host-only candidates rejected intermediate states; those
diagnostics are retained. The successful version handles the actual owned
recovery rather than assuming removal has already completed.

Thirty cached load samples in the uninterrupted long trial reached CPU67.8%,
T5–8 DSP peak66.5% and T1–4 peak53.2%. These are snapshots under the owner's
workload, not matched neutral/active eight-track prices or a formal lightweight
qualification. No host kernel panic occurred in these current direct-USB runs.
The historical1562second persistent Undo failure remains unexplained; the new
acknowledged long run did not reproduce it. The deliberate USB-interruption
case above is different: removal was verified, with no persistent M/S state.

## Owner's observations, separate from agent telemetry

- Prompted to use stereo T1/T5, nonzero M/S, both stock FX on each and held-SCENE
  F: **“Audio normal with both FX; XVOL works.”**
- On the disposable project: recognizable T1 M/S, settings CAPTURE TO A,
  SAVE PROJECT, change M/S/CLEAR A, RELOAD PROJECT:
  **“Both value and capture restored.”**

The agent did not listen or attest to the owner's sound judgment. Power-cycle
durability and native M/S parameter locks/LFO/Part Copy/Reload are not claimed.

## Native CF flash, cold startup and restoration

After the owner explicitly authorized the normal CF procedure, the card's
projects, samples and Modwerk files were backed up privately:36,513 files,
12,475,513,025 bytes, every copied file size/SHA256 verified against its source.
The source was read-only during copying. Two protected macOS housekeeping
folders were included only in an additional full-device image: its embedded
integrity checks passed, but macOS refused to mount it; the verified ordinary
file backup is the usable project backup. No card contents are published here.

One real OS image was staged in the card root at a time. The old0.7 update
image was parked without changing its data. The two original MODWERK saved-set
files were SHA256-matched to the backup at every stage; no module Keep ran.

1. The exact candidate `.bin` SHA256 above was copied/read-back verified. The
   owner ran native SYSTEM > OS UPGRADE, continued the same-version warning
   and reported **“updated adnd rebooted.”** Fresh USB reads returned exact
   Baseaa448, baseline508a0071 and all nine expected compatible modules. NOR
   layout changed from the original two-slot installation to a standard
   single-image CF installation.
2. The owner was asked to stop, switch off, wait10seconds and switch on, and
   reported **“restarted, starts normally and USB connected. continue.”** A new
   USB connection independently verified exactaa448, the same whole-set digest
   and live inventory. This covers the requested exact-image flash/power cycle.
3. Unchanged official Elektron1.40C `.bin` SHA256
   `34695b606eb00e1b4dded5fd0c4b66f3a460522a632e47d7416dbd220599e1ad`
   was staged/read-back verified. The owner performed native CF OS UPGRADE and
   rebooted. Asked whether OS1.40C started normally, they reported **“yes. it
   does.”** This is an owner-reported official-OS restoration and startup;
   the agent did not observe the stock screen. DIN emergency recovery was not run.
4. The original Baseeb667 was reconstructed privately from its exact older
   source/greedy codec; expected original release sizes and unchanged stock
   bootloader copy were checked. Its prepared `.bin` SHA256 was
   `0830b4babd29784b1de65e4c3794dcfcc720be3e49cf6ecd7539eeffb7e5fd0f`.
   After native CF installation/reboot, the owner reported **“done, up.”** Fresh
   USB reads matched exact original Baseeb667 and whole-set digesta60599b1
   above, with all ten original live module IDs/layouts/names. The single-image
   NOR layout remains: the former dual-slot fallback layout is not reconstructed.

The runtime Base and exact saved/live module set are restored. Final card
cleanup restored the old root image/name and original AppleDouble bytes with
SHA256 verification, removed only this test's update image/holding folder,
rechecked both saved module files against the backup and safely ejected the
card. The owned USB bridge stopped and the shared unit queue was released.
No broad hardware/recovery guarantee, native M/S locks or full performance
qualification follows from these observations.

## Edge cases and remaining work

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| Exact image startup | Packed.run differs from plain linkage | Official RAM boot, exact MAIN/Base hash | pass |
| FX on both cores | Processor routing or slots collide | Owner's T1/T5 stereo/nonzero M/S/both FX | owner reports pass |
| Native scene F | Custom dial captures XVOL gesture | Owner held SCENE and turned F | owner reports pass |
| Project checkpoint and capture | Module state lost or native bytes overwritten | Owner Save/change/clear/Reload | owner reports restored |
| Long-lived publication | Retirement hangs after extended use |1800.003731875s, acknowledged Undo, independent baseline | pass |
| USB unplug | Host retains a stale trial | Owner's accidental unplug, independent state checks | interrupted run; baseline restored |
| Normal module names plus USB Audio | Descriptor teardown loses host reply |180s trial, then corrected20s reconnect/retirement check | corrected client acknowledged; independent baseline verified |
| Wrong reconnect owner or stale state | Client falsely reports success |38 focused host tests, fixed protocol expectations | pass |
| Full physical pricing | Unbounded CPU/DSP or frame share | Matched eight-track neutral/active prices | not run: this release Base has no development control/measurement interface |
| Flash and cold boot | NOR/container startup differs from RAM | Exact-image native CF update, owner power-off restart, fresh identity/inventory | pass on exactaa448 |
| Official-OS restore | Failure prevents returning to stock | Unchanged1.40C native CF installation and owner reboot | owner reports normal1.40C startup; DIN emergency recovery not run |
| Final original setup | Unit remains on test Base | Originaleb667 native CF install/reboot; exact whole-set/live inventory read | original Base and exact ten modules verified; former dual-slot NOR layout not reconstructed; cleanup verified |

No emulator, OctaPanel or firmware-execution harness was built or run. The
exact-build native CF/cold-start result, attributed official-OS restoration
and original runtime/module restoration above do not assert a full automated
procedure pass, worst-case pricing, universal recovery or module release.
No further unit operation is planned for this record. Computer readiness and
maintainer review determine the submission handoff; this is not a module release.
