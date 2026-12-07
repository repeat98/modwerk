# Tempo LFO — site plan (OS 1.40C)

Measured facts below come from published octabam REPITCH sources and the
sibling LFO-PMTR drafts. Spans that need a local OS extraction are marked
**fill**. Run:

```sh
python3 sdk/drafts/tempo-lfo/fill_guards.py --os ~/path/to/section_3_MAIN_OS.bin
```

for reference hashes only — this tip does **not** Detour lea/store.

## Behaviour

| Piece | Mechanism |
| --- | --- |
| TSND (39) | after_store `tm_on_store`: `PROJECT_BPM24` (`0x8000181c`, the running tempo) = setting ± swing |
| TMPO (40) | after_store `tm_on_set_store`: the setting `0x80000020` (BPM × 24, what the TEMPO page shows), its saved copy `0x100b1480`, stock's targets `0x80001814`/`0x80001818` and `PROJECT_BPM24`, written with interrupts masked |
| Swing | the base's pick puts the word to 0x4000, then stock's LFO pass adds depth × wave and clamps it to 0…0x7F00 (`0x4000d05a`–`0x4000d07a`); swing = word − 0x4000 (the module also puts it back after reading); tempo = centre + centre × swing / 32768, clamped to 720…7200. The first TMPO build mapped the whole word onto 30…300 BPM and threw the tempo between the two |
| TMPO centre | the setting when TMPO first moves it; taken again whenever the setting differs from what TMPO last wrote (a hand turn) |
| PTN | byte `0x80000024` non-zero: TMPO writes nothing |
| Manual edit | Stock **TEMPO** key / LEVEL |

Stock's own setter (`0x4009c708`) is not called: it ends by posting to a UI
queue with no room check, which is not safe from the audio path. Publish is
**global** (last writer wins); this module does not own per-track scale (**TSPD**).

## PMTR index assignment (coordinated map)

| Index | Label | Module |
| --- | --- | --- |
| 30 | PROB | Trig Prob |
| 31 | RST | Seq Reset |
| 32 | SLIC | Slice Num |
| 33 | SWING | Swing LFO |
| 34 | TSPD | Track Speed LFO |
| 35 | TLEN | Track Len |
| 36 | PHAS | Track Phase Offset |
| 37 | SPOS | Seq Pos |
| 38 | TSTR | Time Stretch |
| **39** | **TSND** | **Tempo LFO (this)** |
| **40** | **TMPO** | **Tempo LFO (this)** |

Index **39** is the next clear unused slot after the nine parked peers
(loader room 16). Confirm against the Project store allocation lock
(`lfo-pmtr-index-allocation.md`) if another claim lands first.

**Out of scope for this tip**

- Track scale/speed (`tr+0x51`) — owned by **TSPD**
- `ev_audio_step` / Play Modes / SPOS remapper sites — not claimed
- Catalog pin / Accept — still **SHUT** (MOP-250); USB smoke PASS (mop205);
  audible Undo + Keep-auth protocols tip-ready (mop250); AFK must not
  `device_keep` without Jon Accept auth

## LFO destination (audio)

| what | address | note |
| --- | --- | --- |
| destination pick | `0x4000d046` (6 B) | base `mw_lfo_pmtr_pick` (#2751) — **do not Detour** |
| dest store | `0x4000d07a` (6 B) | base `mw_lfo_pmtr_store` + contribute `after_store` → `tm_on_store` / `tm_on_set_store` |
| PMTR count (audio) | `0x400d38a8` | base-owned |
| PMTR formatter | `0x4003bf64` | base-owned; prints **TSND** / **TMPO** from the contribute labels |

## Project tempo record

From REPITCH `repitch.s` (published module source):

| what | value |
| --- | --- |
| `PROJECT_BPM24` | `0x8000181c` (long) |
| Range | 720…7200 (= 30…300 BPM × 24) |
| Consumers | Frame builder / MIDI clock / REPITCH tempo scale |

## Publish without fighting peers

Contribute ABI 2 wires `tm_on_store` as `after_store` so publish runs only
when the base store hits TEMPO words — do not claim `0x4000d07a`. Do not
subscribe to `ev_audio_step` (SPOS / Play Modes ownership). Do not write
`tr+0x51` (TSPD).

## Panel / UI claims

| what | plan |
| --- | --- |
| Base edit | Stock TEMPO key (no new gesture) |
| uiClaims | `[]` |
| Modulation | LFO SETUP → PMTR = TEMPO |

## Catalog / publish ceiling

| Stamp | State |
| --- | --- |
| MOP-204 tip scaffold | Parked draft; catalog **SHUT** |
| MOP-205 USB smoke | SETUP TEMPO + words/BPM24 PASS; not Proven |
| MOP-213 tip publish gates | `cycles.static` **624**; qual recipe hooked; measured / WAV / `tests.qualification` place / catalog still open |
| MOP-226 catalog-gate honesty | Smoke + static + qual hooks restated; pin still **SHUT**; no Accept / Proven invent |

Catalog pin **SHUT**. No Accept. No force-list. No invented Proven.
Current stamp:
[`evidence/catalog-gate-mop226-2026-11-25.md`](evidence/catalog-gate-mop226-2026-11-25.md)
/ hub [MOP-226](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md#tempo-lfo-catalog-gate-honesty-mop-226)
(publish gates [MOP-213](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md#tempo-lfo-tip-publish-gates-mop-213)).
