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
No Keep, flash, adoption of a foreign card set or cost-table write was sent.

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
no Keep was sent. A final original-Base/ten-module power-cycle verification is
still pending and is not claimed by checking this nine-module RAM baseline.

The new compact encoder packs the internal.run stream. `build_core.py` builds
MAIN.raw from that already packed stream; the uploaded hash above is that
MAIN, so the observed RAM boot did exercise its.run unpacker. The outer NOR
bootloader/container path and a cold NOR boot are separate, untested claims.
Native/browser bytes, unchanged decoder format and bootloader-copy proofs
remain structural evidence, not a flash/recovery guarantee.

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
| Flash and cold boot | NOR/container startup differs from RAM | Reviewer requested exact-image flash/power cycle | not run: RAM-only authorization; backup/recovery preparation pending |
| Official-OS restore | Failure prevents returning to stock | Official CF/DIN recovery procedure | not run: separate persistent-write approval and staged backups required |
| Final original setup | Unit remains on temporary Base | Owner power cycle, original ten-module identity check | not run: awaiting owner action after RAM checks |

No emulator, OctaPanel or firmware-execution harness was built or run. No
flash/recovery success, full procedure pass, original-setup restoration or
module release is claimed. This proposal remains a draft for the remaining
reviewed hardware requirements.
