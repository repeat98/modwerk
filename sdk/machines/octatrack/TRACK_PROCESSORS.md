# Returning track processors (proposal)

This shared Base service is under review. It is not a released capability.
The separately developed M/S Balance module processes stereo before both FX
slots. Its controller, DSP, AMP control and project files remain module-owned.

## Shared route and package contract

Base-owned DSP site 0 calls the returning processor aggregate, then the
existing key-bus tap, replays the displaced instruction and enters FX1/FX2.
Source-chain skip exits and post-FX Sidechain MON remain intact. Neither FX
slot is occupied. This is a DSP region, not ColdFire event index 0.

Up to 16 independently owned processors share the aggregate, sorted by declared
order and then module ID. Actual P/Y/cycle capacity can refuse a combination.
Base allocates private Y state within `$800..$BFF` and `$CC1..$FEF` on both
cores, excluding declared stock data, Matrix's `$C00..$CC0` and Sidechain's
`$FF0..$FFF`. Modules declare virtual state references instead of physical
claims or allegedly spare bytes.

The existing ABI 10 engine carries a versioned returning descriptor: a long
BRA past metadata, magic `MWT`, authored code, P/Y relocation records,
initialized state, track stride, control/reset offsets, byte range, neutral
and order. `processor_contract.h/c` define and validate it. Base copies a
deterministic returning program and state; transport retains no pointers into
module code. The Base-owned aggregate alone occupies feature 16 in the
existing allocator.

Optional source-runtime engine schema 2 declares confined `.asm` sources, a P
table and a virtual-state layout/initial file. Independent fresh P/Y assemblies
prove relocation before the real ABI 10 encoder attaches it. Filesystem escape,
symlinks, undeclared includes, overlapping relocations and malformed layouts
are refused. Existing C-only recipes and engine schema 1 retain their paths.
Legacy Sidechain, Matrix and Analog BD trust rows remain separate. Returning
controllers do not require a digest row compiled into Base: controller, DSP,
table and state updates travel in their own packages.

## Native admission and controls

The loader offers a narrow optional engine-data admission seam after validating
encoded bounds. A machine can materialize native words for its predicate and
PREPARE under the stable lock. The ordinary fallback invokes the existing
metadata-only predicate. Pool allocation replaces all scratch pointers with
owned native arrays before publication; PREPARE scratch is never a lease.

`modwerk_track_controls(entry, epoch, revision, lo, hi)` validates the actual
owner generation, tick entry and caller PC. Eight bytes name T1–4 then T5–8,
MSB first. The declared byte range is checked before requests change. Core A
handles T5–8; core B handles T1–4. Opcode 13 carries only the member index/reset
and four bytes. Currently placed Base metadata supplies that member's private
Y cells. All fields validate before any write; no caller-selected DSP address
is accepted.

Result 1 certifies both cores' exact epoch/revision/value ACKs; 0 is pending;
negative results indicate unavailable, closed or invalid state. New membership
or activation invalidates old ACKs. Latest intent survives a capacity pause and
in-flight older updates. Unchanged placed code can reset/re-enable after
capacity returns without STOP. Controller changes quiesce the chain through
both known-off ACKs and drained jobs before old program storage is reused.
Unknown jobs retain resources and close the boot. Reserved Base transport
generations and runtime owner generations have disjoint bounded namespaces;
exhaustion refuses.

`modwerk_track_publication` exposes only the actual execution image's publication
serial. Unrelated MODULES READY preserves it; Undo/reactivation changes it.
Zero means absent or exhausted. Modules never infer it from addresses or the
owner epoch.

## Budget and lifecycle

The aggregate sums existing executed/hardware prices plus a conservative wrapper
allowance, reserves before ENABLE and retains capacity until known-off/drained.
Mandatory bank/publication plans can pause it while preserving request context.
Ordinary uncommitted FX picks keep their refusal policy. Heavy scans stay outside
the short full-mask publication fence. Each fresh budget check shares one bank
scan across cores; no bank-dependent result is cached between checks.

The direct settings action API is upstream Base support, reviewed separately
in #2359. This processor proposal adds no settings ABI. Completing temporary
whole-set readiness does not permit saved-set writes during a trial.

## Binding and packaging

The generated binding's `dspFeatures` is the ledger-service mask read from the
exact compiled `resident_engines.c` and canonical DSP ledger, checked against
the build proof. Every compile-time branch must agree on that mask. Program
areas remain the upstream separate unledgered service `0x100`. Unknown
expressions or changed compiled inputs refuse binding. Older bindings without
this field retain their key-bus-only interpretation. Draft source never
advertises a service on an older published download.

Base-only bounded-lookahead packing uses the existing section format. It
compares against ordinary packing and cannot choose a larger result. Native
and browser builders share fixed tie rules. Host fixtures pin parity and decode
through the unchanged decoder model and independent codec. Ordinary firmware
and module packing are unchanged. This packaging adds no audio-path work and
changes no device decoder.

Released Base 0.8.4 identities and size records must remain unchanged. Current
integration targets 0.8.5. On 30 November the official generation command
stopped in its first, empty-controller-trust-row pass: 852,120 container bytes,
408 over the 851,712-byte limit. Final controller rows and browser parity were
not generated. This is a size blocker, not a qualified 0.8.5 candidate. No
other feature or size guard was removed to make room; the maintainer decides
how to proceed.

## Proposed BlackPyramids compatibility

BlackPyramids' proposed Y `$7A5..$FEB` overlaps the processor arenas on both
cores and Output Matrix's `$C00..$CC0` on core A. Persistent states cannot
share those addresses. The existing `shared` flag describes the cross-core
window; it does not let independent features overwrite each other.

The maintainer owns the overlap decision. No change is requested from this
proposal for now. Explicit compatibility restrictions and user messages remain
proposals, not implemented guards for an unpublished voice.

## Evidence and limits

The earlier Base `aa4481c3` is the unit-tested build. Its full identity, image
hashes and observations are in the [29 November unit record](../../../docs/verification/2026-11-29-returning-processors-mkii.md).
It RAM-booted, completed the acknowledged 30-minute retained trial/Undo, and
started after native CF installation and a power-off restart on the submitter's
MKII. Owner reports cover live FX on both cores, native XVOL and project
Save/Reload restoring the M/S value and capture. Trial time is separate from
continuous playback time; playback stopped for the persistence check.

The owner reports normal official 1.40C startup after CF restoration. Independent
USB reads then verified the restored original `eb667962` Base and exact original
ten-module set. Card cleanup and saved-file hashes passed. Standard CF
installation leaves one NOR image; the previous two-slot fallback layout was
not reconstructed. No module Keep ran. These observations do not qualify the
new 0.8.5 integration or guarantee recovery on other units.

The historical 1,562-second persistent Undo failure remains unexplained. It
was not reproduced by the acknowledged current long run. The host-only USB
Undo confirmation fix is separate work, split out of this Base proposal; the
unit record retains its historical test observations. No native M/S parameter
locks, LFO assignments, Part Copy/Reload or formal matched eight-track pricing
are claimed. No emulator, OctaPanel or firmware-execution harness was run.

The maintainer accepts and releases the cumulative Base before M/S receives
its own module submission. Claimed DSP regions remain
`octatrack/returning-processor-chain`, `octatrack/returning-y-800-bff-both` and
`octatrack/returning-y-cc1-fef-both`. Both FX slots remain available.
