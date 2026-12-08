# Octatrack diagnostics pass, 7 December 2026

An owner's pass ([/modwerk-diagnostics](../../.claude/skills/modwerk-diagnostics/SKILL.md)) over the diagnostics members
share. Nothing below was reproduced on a unit. One cause got its missing diagnostic field in this pull request; the rest
are hypotheses, each with the step that would confirm it.

## Evidence

The read-only D1 route (no read key in the environment) returned 50,347 retained records from 335 sharing identities,
uploads up to 2026-12-07 14:11 UTC. The pass read the records since the last full pass (2026-11-25 14:04 UTC): 26,622
records from 201 identities. The site serves base 0.8.5 (`ddb56b72`).

Stability per base from the summary (the owner's development unit left out; each unit's incident log covers its whole
history, not only this window):

| Base | Units | Hours logged | Stalls | Crashes | Freezes until a restart (playing) | Syncs kept |
| --- | --- | --- | --- | --- | --- | --- |
| 0.8.5 | 116 | 518.3 | 2 | 0 | 4 (1) | 242 of 302 |
| 0.8.4 | 22 | 121.1 | 2 | 0 | 0 (0) | 19 of 23 |
| 0.8.3 | 56 | 244.0 | 0 | 0 | 0 (0) | 108 of 118 |

## Open

1. **Large syncs run out of time at `activate` (30 records, 4 units, 29 November to 7 December, bases 0.8.3 and 0.8.5).**
   Sets of 11 to 23 modules, most sent to a unit with nothing installed, failed 9 to 24 s after they began, with the
   transfer error kind `OtherError` and EP0 counters that show every control transfer completed. On the same units,
   smaller sets went through minutes later in about 2 s (one unit: 21 modules failed five times, then 5 kept; 13 failed,
   then the same set without one module kept). Other units kept sets of up to 24 modules. The timing matches the link's
   publication deadline (`setBudget`: 10 s, or 0.5 s a module past 20), and the base's publication waits for DSP room as
   an engine does, which finding 64 left open ("any other switch refused for good stalls a set"). The record could not
   tell the deadline from a malformed reply, nor what the base waited on. This pull request marks the deadline
   (`kind: TimeoutError`) and records the loader's last refusal after an unconfirmed publication.
   Confirm: on a unit with nothing installed and a project whose Parts name many module effects on both cores, sync
   about 20 modules and watch whether the publication stops advancing, and the refusal the new field carries.
2. **Transfers that stop at `stage` (18 records since 1 December, 2 units, macOS, Opera and Chrome).** The 30 November
   hypothesis (large control transfers on some hosts). One unit failed every `begin` 12 times in 40 minutes, with 11 data
   stages primed and 2 completed, and never kept a sync; the other kept one 50 minutes later.
3. **DSP stalls found at a start, on units with 7 to 14 modules (4 records, 2 units, bases 0.8.4 and 0.8.5).** Each stall
   record is read at the next start after a session that ran hot (CPU 98-100 %) or braked. Same family as finding 79 and
   the 25 November hypothesis 1. Confirm: one of those sets restored on a unit, played near the limit, then stopped.
4. **One freeze while playing on 0.8.5** (UI task, stock code, six modules, about 28 minutes into the session). One event
   in 518 hours; the base's address names were not at hand to name the routine.

## Not open

- **Freezes in stock's USB DISK reply wait or flash routines (0.8.5, 5 units).** USB disk mode or an OS upgrade or
  reflash, as the summary marks most of them. Three were not marked: two in the reply wait without the PROJECT > SYSTEM
  key walk before them, and one at an address 0x3c past the listed reply-wait range. Whether the summary's filter should
  take them needs that address named first.
- **Restores refused for a module linked to the base that saved the set (20 since 5 December).** Base-linked modules
  (Analog BD, Sidechain Compressor, USB Audio, Recorder Loop) after a base update, as designed; no unit was refused twice.
- **Refused syncs.** In use (21 records, 12 units), busy, conflict and module memory: loader refusals the site words for
  the musician.
- **Link failures** (claim-failed 79, no-device 42, open-failed 21): another tab or app held the unit, or the picker was
  closed; each has its message. **Build failures** (38): card-build selection checks, not failures.
