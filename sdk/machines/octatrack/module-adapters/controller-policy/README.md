# Controller association, transport, write lease and board

These files hold the board-only lifetime contract for the resident Sidechain,
Output Matrix and Analog BD engines. `controller_board.c` binds their packages
to it from the compiled trust rows (empty by default; the beta base's are
`module-adapters/controller-policies.json`). Analog BD's reset restores its
engine's authored boot record (its tables) rather than zeros. The strong
buffer-policy bridge has zero entries and refuses every buffer and
fixed-resource claim.

`controller_association` accepts a trusted compiled declaration and keeps the
encoded package SHA256, source-policy SHA256, module and policy/state/parameter
revisions together. A reconstructed, registered pool allocation then binds its
whole canonical extent, image offset/length and a board-issued nonzero monotonic
generation. Uploaded addresses, package names, caller readiness and a reused
pool address cannot establish this association.

All calls require the actual loader's stable lock. The production adapter still
needs to provide and independently qualify each backend callback:

Positive proof callbacks require exactly `1`; missing or unknown proof refuses.
An unknown publication result quarantines both images rather than confirming
ACTIVE. A `0` publication result means definitely unchanged, not partial commit.

- `owns_image` checks the whole actual registered allocation, including the
  header and patch sites, against the immutable binding.
- `resources_idle` checks complete current, target, future and retiring resource
  claims on both cores, including physical shared aliases. Only an exact owned
  lease may be excluded from a conflict with itself.
- `writes_blocked` includes the saved-file export latch.
- `start` owns the actual submitted packet and ACK slot. Its result distinguishes
  definitely unchanged work from an owned pending job and an unknown/touched job.
- `job_closed` confirms that the backend released that exact job's packet/storage.
- `publication_confirmed` follows actual DSP acknowledgment and ColdFire commit.
- `roots_clear` checks current, paused and foreign controller references, including
  the independently required Analog BD Part fence.

Jobs bind generation, a board ticket, the actual 16-bit wire sequence, core,
operation, reset offset/count and CAS expected/desired masks. RESET ranges are
bounded to 24 words. The ticket alone orders jobs. The load meter's packets wrap
the wire sequence while a controller stays active, so a job after the wrap has a
smaller number than the last one; the transport never lets one job span the wrap.
Exhausted generations and tickets refuse. The RESTORE job
operation is reserved and closed. `mw_controller_restore` instead re-arms a
disabled (RETIRING) generation whose image is published again (an abandoned
removal, a rolled-back replacement) for a complete zero reset and enable, only
while every other held slot of the feature is disabled or untouched.

Each core must acknowledge initialization, release its reset job storage and
acknowledge activation before the pure pending-journal query permits control
writes. The initial acknowledged ColdFire commit is possible before ACTIVE;
only the actual publication callback establishes ACTIVE. This query is not a
public readiness interface. Production must resolve a reviewed controller entry
to its exact owned image/package/policy/generation binding.

The write lease runs on every frame a leased hook fires, installed or active.
Begin therefore keeps its resolution of each call site (the owner, its bound
slot, the trusted row and the backend's `owns_image` result) while the loader's
owner epoch (`modwerk_runtime_owner_epoch`: every install, discard, reclaim,
publish, restore and journal switch, odd while one is under way) and the
registry's last bound generation stay unchanged. Every Begin still checks the
caller's stack, the slot's state and jobs, `writes_blocked`, `resources_idle`
and the owner's ledger entry and header (`modwerk_runtime_owner_held`); a slot
that is not writing costs no owner check. End checks the stack and the slot's
state, and trusts Begin's owner check for the same render while the owner epoch
is even and unchanged, the registry generation and the slot binding are the
same, and the stable lock has been held since Begin; otherwise it takes the full
query. So an owner or header changed during a render is refused at the next
Begin, one render later than an End check would, and that Begin cancels the
binding, quarantining the predecessor with it. `test_controller_board.py`
(mode 11) counts those checks: one owner check a steady pair.

Cancellation, timeout, partial acknowledgment or unknown submission retains both
incoming and predecessor images/resources. Late ACKs can drain owned jobs but
cannot make a quarantined generation ready. Retirement requires exact disable
ACKs on every required core, actual job release and foreign-root clearance. A
predecessor also remains held while an incoming journal references it, until the
incoming generation is actually ACTIVE or released. No helper outcome alone
authorizes freeing an allocation or publishing a controller.

`test_controller_association.c` uses trusted synthetic backend events and the
actual resident resource oracle at two pool origins. It checks identity/layout
drift, owned extents, sequence exhaustion, partial ACK quarantine, pending CF
publication and retirement. Native C execution and MCF54455 compilation do not
prove actual transport integration, audio headroom, physical timing, complete
base fit or reboot persistence. Source-bound controller declarations and the
loader's asynchronous pending/generation backend remain separate qualification.
