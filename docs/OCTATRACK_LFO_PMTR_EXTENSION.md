# Base-owned LFO PMTR extension table (`ot_lfo_pmtr_dest`)

Status: **in review for `base/octatrack-next`** (#2751, hook index **63**). The
formatter, count, SETUP encoder beq, destination pick and destination store are
declared in `sdk/machines/octatrack/events.json` and read by
`sdk/machines/octatrack/elekloader/lfo_pmtr_dest.c` / `.s`. The destination is
picked at `0x4000d046`, after the lea, so the lea stays stock and FM Synth’s
`0x4000d03e` replay keeps its bytes. Development twins with it ran on a MKII
(6 and 7 December 2026). The committed `octatrack-base.elemod` is rebuilt with
the next base release (`npm run octatrack:base -- --write`).

Related: [events and tables](module-guides/README.md#hooks),
coordinator index lock in the Project store (`lfo-pmtr-index-allocation.md`).

## Why

Stock audio LFO PMTR destinations are indexes **0–29**. Parked drafts and
TEMPO LFO each contribute one extended destination (indexes **30+**). Without
a base-owned table, each alone-sinks the shared count / formatter / lea and
collides in one remix.

| Index | Label | Module / draft |
| ----: | ----- | ----- |
| 30–38 | PROB…TSTR | parked drafts / Seq Pos |
| 39 | TEMPO | `tempo-lfo` (fork Keep; upstream first-release pending) |

## Upstream index

On the fork this table used hook index **31**. On `repeat98/main` that index
is already `ot_midi_generators`, so this port appends at **63** (next free
after `ev_frame_deadline` at 62). Packages subscribe by event name; the
generated `MODWERK_OT_LFO_PMTR_DEST` constant carries the index.

## What this land owns

| Piece | Kind | Role | Claimed? |
| --- | --- | --- | --- |
| `ot_lfo_pmtr_dest` | table (index **63**, room 16) | Contributed records (≥30), optional `after_store` (ABI 2) | Yes |
| Count | `own` at `0x400d38a8` | Publishes the highest contributed index plus one (30 with none) | Yes |
| Label formatter | `jmp` at `0x4003bf64` | SETUP label for contributed indexes | Yes |
| SETUP encoder beq | `own` at `0x4003923c` length 2 | Nop stock `beq.s` | Yes |
| Destination store | `jmp` at `0x4000d07a` length 6 | Store + optional `after_store` | Yes |
| Destination pick | `jmp` at `0x4000d046` length 6, after the lea | `words[track]`, or a sink word for an index nobody contributes | Yes |
| Destination lea | `0x4000d042` | Stays stock, beside FM Synth's take at `0x4000d03e` | No |

## Indexes nobody contributes

The dial runs to the highest contributed index, so a gap below it, or a value
a saved Part holds from another module set, shows `--`. Its LFO writes land
in a base-owned sink word, never at stock's `2 * index` past the track's
64-byte block, which for 32 and up is the next track's (#2268).

## More than one destination in a module

The package builder takes one contribution per table, so a module with several
destinations lays its records out one after another and sets
`MODWERK_LFO_PMTR_MORE` in the flags of every record but the last. The base
reads up to four in a run (Tempo LFO: TSND 39, TMPO 40). The site refuses a
package whose run would read past its image, as a MORE flag on its last record
does, or ask for a fifth record (`module-set.ts`), so a stray flag never reaches
a unit.

## What it costs at rest

The pick and store sites run for every LFO on every track, every frame, once
any module contributes. Their stock path (an index below 30, a word nobody
contributes) is a test and the replay, kept together at the top of
`lfo_pmtr_dest.s`; everything else sits after it. With the slow paths first,
Tempo LFO installed and unused cost 1.4 points of the frame interrupt; with
this layout 0 (MKII, 7 December 2026).

## The word an LFO writes

For a contributed index the base's pick points the LFO at `words[track]` and
puts it back to 0x4000 first, then stock's LFO pass adds depth × wave and
clamps to 0…0x7F00 (`0x4000d05a`–`0x4000d07a`). So the word an `after_store`
reads is the centre plus one LFO's swing: map it as a swing around something
the musician set, not across a whole range (Tempo LFO, 6 December 2026: a build
that mapped 0…0x7F00 onto 30…300 BPM threw the tempo between the two).

## Provenance

Port of fork scaffold `141322f42` through after_store ABI 2, remapped to
upstream index **63**, **without** the lea claim from `6210dacde` so published
FM Synth does not conflict; the destination is picked after the lea instead.
