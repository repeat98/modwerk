# Returning track processors (proposal)

This shared Base service is under review. It is not a released capability.
The separately developed M/S Balance module processes stereo before both FX
slots; its controller, DSP, AMP control and project files remain module-owned.

## Shared route and package contract

Guarded site0 calls the returning processor aggregate, then the existing key-bus
tap, replays the displaced instruction and enters FX1/FX2. Source-chain skip
exits and post-FX Sidechain MON remain intact. Neither FX slot is occupied.

Up to16 independently owned processors share the aggregate, sorted by declared
order then module ID. Real P/Y/cycle capacity can refuse a combination. Base
allocates private Y state within800..bff andcc1..fef on both cores, excluding
stock data on both cores, Matrixc00..cc0 and Sidechainff0..fff. Modules declare
virtual state references instead of physical claims or allegedly spare bytes.

The existing ABI10 engine carries a versioned returning descriptor (long BRA
past metadata, magicMWT), authored code, P/Y relocation records, initialized
state, track stride, control/reset offsets, byte range, neutral and order.
processor_contract.h/c define and validate it. Base copies a deterministic
returning program plus state; transport retains no pointers into module code.
The Base-owned aggregate alone occupies feature16 in the existing allocator.

Optional source-runtime engine schema2 declares confined .asm sources, a P table
and a virtual-state layout/initial file. Independent fresh P/Y assemblies prove
relocation before the real ABI10 encoder attaches it. Filesystem escape, symlink,
undeclared includes, overlapping relocations and malformed layouts refuse.
Existing C-only recipes and engine schema1 retain their paths. Legacy Sidechain,
Matrix and Analog BD trust rows are unchanged. Returning controllers do not
require a digest row compiled into Base; their controller, DSP, table and state
updates travel in their own packages.

## Native admission and controls

The loader offers a narrow optional engine-data admission seam after validating
encoded bounds. A machine can materialize native words for its predicate and
PREPARE under the stable lock. The ordinary fallback invokes the existing
metadata-only predicate. Pool allocation overwrites all scratch pointers with
owned native arrays before publication; PREPARE scratch is never a lease.

modwerk_track_controls(entry,epoch,revision,lo,hi) validates the actual owner
generation, tick entry and caller PC. Eight bytes name T1..4 thenT5..8, MSB first.
The declared byte range is checked before requests change. CoreA handlesT5..8,
coreB handlesT1..4. Opcode13 carries only member index/reset and four bytes;
the currently placed Base metadata supplies that member's private Y cells.
All fields validate before any write. No caller-selected DSP address is accepted.

Result1 certifies both cores' exact epoch/revision/value ACKs;0 is pending and
negative unavailable/closed/invalid. New membership or activation invalidates
old ACKs. Latest intent survives a capacity pause and in-flight older updates.
Unchanged placed code can reset/re-enable after capacity returns without STOP.
Controller changes quiesce the chain through both known-off ACKs and drained
jobs before old program storage is reused. Unknown jobs retain resources and
close the boot. Reserved Base transport generations and runtime owner generations
have disjoint bounded namespaces; exhaustion refuses.

modwerk_track_publication exposes only the actual execution image's publication
serial: unrelated MODULES READY preserves it; Undo/reactivation changes it.
Zero means absent/exhausted. Modules never infer it from addresses or owner epoch.

## Budget and lifecycle

The aggregate sums existing executed/hardware prices plus a conservative wrapper
allowance, reserves before ENABLE and retains capacity until known-off/drained.
Mandatory bank/publication plans can pause it while preserving request context.
Ordinary uncommitted FX picks keep their refusal policy. Heavy scans stay outside
the short full-mask publication fence. Each fresh budget check shares one bank
scan across cores; no bank-dependent result is cached between checks.

The direct settings action API is upstream cumulative Base support, reviewed
separately in2359/2366. This processor proposal adds no settings ABI. Completed temporary whole-set readiness does not permit saved-set writes
during a trial.

## Binding and packaging

The generated binding's dspFeatures is the ledger-service mask read from the
exact compiled resident_engines.c and canonical DSP ledger, checked against
the build proof. Every compile-time branch must agree on that mask. Program
areas remain the upstream separate unledgered service0x100. Unknown expressions
or changed compiled inputs refuse binding. Older bindings without this field
retain their key-bus-only interpretation; draft source never advertises a
service on an older published download.

The current cumulative Base plus this service exceeded the851712-byte packed
slot by5196 bytes. Base-only bounded lookahead now selects a smaller parse in
the existing section format. It compares against ordinary packing and cannot
choose a larger result. Native and browser builders share fixed tie rules;
synthetic fixtures pin parity and decode through the unchanged boot decoder
model and the independent codec. Ordinary firmware/module packing is unchanged.
This is computer-side packaging work, with no extra instructions in the audio
path and no device decoder change.

## Proposed BlackPyramids compatibility

BlackPyramids' proposed Y7a5..feb overlaps the processor arenas on bothcores
and OutputMatrix's c00..cc0 oncoreA. Those persistent states cannot share the
same addresses. The existing `shared` region flag means the cross-core window;
it does not grant permission for independent features to overwrite eachother.

For M/S Balance, making it unavailable while BlackPyramids owns the conflicting
memory is acceptable. The future integration must enforce explicit compatibility
checks and show a clear message when the combination is selected. It must
release the actual processor-service allocation, not merely hide a dial or
skip one synth track: persistent allocations span several tracks. This avoids
moving the tested M/S implementation or consuming an FXslot. It is a proposed
restriction, not a claim that an unpublished voice's guard is already integrated.
The existing chain/Y board claims remain; final distinctfeature-bit allocation
must be coordinated before the voice enters the cumulative ledger.

## Evidence and limits —29November2026

Merged cumulative target7da847dabf00395a88e727c6ac7718c0be6eeba7. Regenerated
through official `octatrack:base --beta --write`, including the new saved-set
restore/stall fixes. The source conflict preserves the upstream restore-wait
record and the processor proposal's fully-published-trial readiness gate.
Native actual-loader/modset cases pass, including a not-yet-restored card set
and a closed card gate. Backend card/DSP facts are substituted; no firmware or
DSP execution harness or emulator is used.

New Baseaa4481c375da757b2a81a2bff774a54f90bb75a9cdda8f13221d2d947b4c2ed4.
Browser/native firmware SHA2566723836ba3fb054268266c303e92dd5097961b96b9eec62fa8b51048cfa4b4ed.
MAIN1364180/1572864 bytes; packedcontainer850656/851712 (1056spare).
Browser/native bytes, declared sites and retained bootloader-copy proofs pass.
These are computer structural checks, not a boot or recovery guarantee.
This exact image has now RAM-booted on the submitter's MKII and completed an
acknowledged30-minute trial/Undo. See the
[29November exact-build record](../../../docs/verification/2026-11-29-returning-processors-mkii.md)
for owner audio/XVOL/save-reload reports, cached load readings and the host-only
USB Audio reconnect correction. The owner subsequently authorized native CF
installation: exactaa448 started after the update and a power-off restart,
with fresh USB identity/inventory verification. The owner reports normal
official1.40C startup after restoration. A final originaleb667 reinstall
restored the exact original ten-module set, independently verified; card
cleanup and saved-file hashes passed. The standard CF install leaves one NOR
image; the previous two-slot fallback layout was not reconstructed. No module
Keep ran. Formal matched eight-track physical pricing remains unqualified.

The independently reviewed host-fixture Fix2358 is on a3fa66680 with refreshed
full local checks passing against currentmain. Base-specific fixed reset/Y/
provider/measurement assertions remain here alongside their feature and package
changes; main's original fixed oracles remain in2358. No expectation chooses
its answer from current measured-resource data. The settings-action API is
already retained from cumulative0.8.4 through2359.

On28November the earlier exact e875ac1b Base with M/S cdcb3a51 and unchanged
ApplyScene completed1800.001340625active seconds on the developer's MKII.
Ownerreported T1/T5stereo/nonzeroM/S/bothstockFX normal. OfficialSDKUndo
acknowledged, uploadexit3ms, normalgeneration4; independentread confirmed the
sameBase, EMPTYinventory and initial87f28e setdigest. Cached meters reached
CPU68.4%, coreApeak66.8%, coreBpeak53.1%; these were workload snapshots, not
matched-neutral/active eighttrack prices. A separate180second usual-ten-module
combination preserved audio/XVOL, but USB Audio teardown lost finalCLIACK.
Freshread sameBase/normalgeneration6/EMPTYinventory verified removal; it is
not a clean acknowledged full-set CLIUndo. Originaleb667Base and EXACTa60599
savedset digest and tenlive IDs/layouts were restored after ownerpowercycle.
NoKeep/flash. Two precedingMacUSBpanics were not reproduced on the authorized
directUSB run; a cable/hub cause remains unproven.

The historical1562second persistentUndo cause remains unknown. Current-build
liveFX/bothcores, normalset, load/persistence and longUndo observations are now
recorded for aa4481c3, including native CF/cold startup, attributed official-OS
restoration and exact original module restoration. e875 remains separate older
evidence. Final readiness and maintainer review still apply; no universal
recovery or formal lightweight performance claim is made.
The submitter tests their contribution; the maintainer accepts/releases
the cumulative Base, then M/S receives its separate module submission.

Claims linked to2248: dsp-region octatrack/returning-processor-chain,
octatrack/returning-y-800-bff-both and octatrack/returning-y-cc1-fef-both.
NoColdFireevent index is claimed. Both FXslots remain available.
