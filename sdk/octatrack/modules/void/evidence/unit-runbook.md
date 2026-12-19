# VOID 0.1.0-experimental — unit runbook

Authority for what runs on the unit. Fill results into TESTING.md under dated headings
and tick `evidence/unit-results.md`. Do not mark PASS without the named observation.

## Build (frozen for this run)

| Field | Value |
|---|---|
| Version | `0.1.0-experimental` |
| Package | `public/octatrack-modules/void/0.1.0-experimental.mwrm` |
| SHA-256 | `333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c` |
| Bytes | 6060 |
| ABI / module | 6 / `445be54d` |
| FX id | 33 (`0x21`) |
| Budget | 375 modeled cycles/sample, 132 state words, slots both |
| Native source SHA-256 | `0e489bf772ed79b0623d8c23b5e2c7430392ce0322f37eecf8bdbd052fb82550` |
| Perf stamp | `c534edb6bf36…` |
| Worktree | `.claude/worktrees/module-void` |
| Session socket | `/tmp/void-modwerk-ot.sock` |
| Share socket | `/tmp/void-modwerk-share.sock` |

If the package or native source is rebuilt, recompute both SHAs and restart from preflight.

Helpers: `evidence/unit-commands.sh` · tick sheet: `evidence/unit-results.md` ·
qual stub: `evidence/qualification-fillin.md` · shots: `media/capture-plan.json`.

---

## Preflight (before touching audio)

```bash
cd /Users/iliamurzinov/projects/modwerk/.claude/worktrees/module-void
./sdk/octatrack/modules/void/evidence/unit-commands.sh preflight
shasum -a 256 public/octatrack-modules/void/0.1.0-experimental.mwrm
# must equal 333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c
```

Unit session (this worktree only — do not attach to another session's socket):

```bash
# terminal A — leave running
./sdk/octatrack/modules/void/evidence/unit-commands.sh serve
# terminal B
./sdk/octatrack/modules/void/evidence/unit-commands.sh inventory
# transport STOPPED; working Part == saved Part
```

Record: base identity, bank/Part, inventory. Ask before using the unit if another session holds it.
Grant this terminal Microphone access before Stage 1B audio (macOS Privacy).

---

## Stage 1A — scripted trial (agent, no Keep)

```bash
./sdk/octatrack/modules/void/evidence/unit-commands.sh test
```

| # | Pass if |
|---|---|
| S1 | Exit 0; trial rolled back; inventory matches preflight |
| S2 | Placed on T1 and T5 alone while playing without crash/stall |
| S3 | Placed on every track in the soak without crash/stall |
| S4 | Knob sweep completed; load/loader/self-test lines in `/tmp/void-device-test.md` are clean |
| S5 | Part restored; no leftover VOID in the kept set (trial only) |

Paste `/tmp/void-device-test.md` into TESTING.md. **Fail → fix, new package, restart.**

---

## Stage 1B — VOID behaviours inside a trial (agent, no Keep)

```bash
SECONDS_TRIAL=600 ./sdk/octatrack/modules/void/evidence/unit-commands.sh trial
# or MCP device_trial on the same .mwrm; Undo at end
```

Each row is PASS / FAIL / N/A with a one-line note.

### Placement

| ID | Do | Pass if |
|---|---|---|
| P1 | T1 FUNC+FX2 → VOID → YES | Chooser shows VOID; page opens |
| P2 | T1 FUNC+FX1 → VOID → YES | Same on FX1 |
| P3 | T5 FX2 VOID (other core) | Runs; no crash |
| P4 | T1 FX2 + T5 FX2, different BAL/SRC | Both audible; different settings stick |

### Dry / scrape law

| ID | Do | Pass if |
|---|---|---|
| D1 | BAL 0, DRV/FDBK 127, play | Exact dry by ear; no scrape |
| D2 | BAL 64, SRC LFO, RATE mid | Noise rides the loop; no zipper on BAL 0→64 |
| D3 | BAL 127, SRC LFO | Pure scrape; track buried |
| D4 | After D3, BAL 0 | Dry returns clean; no stuck tone |

### SRC / envelope

| ID | Do | Pass if |
|---|---|---|
| R1 | SRC LFO, MODE 1 then 2 then 3 | Each MODE changes the scrape character |
| R2 | SRC TRCK, ATK 0, REL 0, play then stop | Noise follows level; dies with track |
| R3 | SRC TRCK, ATK high, REL high | Attack/release audible vs R2 |
| R4 | SRC TRCK, silence in | No free-running LFO scrape |

### Shape / width

| ID | Do | Pass if |
|---|---|---|
| W1 | COLR 0 vs 127 | Closed darker / quieter HF; open brighter |
| W2 | HPF 0 vs high | High cut vs more top on noise |
| W3 | DRV up | Soft clip on noise only; dry at BAL 0 still clean |
| W4 | FDBK up with DRV | More sustain/grit on noise; no DC thump on BAL 0 |
| W5 | WID 0 | L=R (or mono sum solid) |
| W6 | WID 127 | Stereo width; mono sum still has mid (not hollow cancel) |

### Isolation / load

| ID | Do | Pass if |
|---|---|---|
| I1 | Two instances; change T1 only | T5 settings and sound unchanged |
| I2 | Replace T1 VOID with NONE | T5 still scrapes |
| I3 | One VOID + stock SPRING or LOFI2 on another slot | Plays; note DSP FULL if refused |
| I4 | Mute Modes OTFX mute on a VOID track | **Known issue:** may still scrape — record what you hear (not a ship blocker, must be noted) |

### USB audio capture (agent; finds dropouts, not taste)

With VOID on T1, BAL mid, SRC LFO, a sustained looped sample playing (not a clap):

```bash
# MAIN+CUE 4ch/44.1k/32-bit via USB; octatrack-clicks.py refuses zeros / short takes
./sdk/octatrack/modules/void/evidence/unit-commands.sh rec
# optional: REC_OUT=/tmp/void-rec-trck.wav with SRC TRCK
```

| ID | Pass if |
|---|---|
| A1 | `rec` exit 0; WAV written under `/tmp/void-rec.wav` (or `REC_OUT`) |
| A2 | `octatrack-clicks.py --expect` passes (no long zero runs / repeated blocks) |
| A3 | Note path + SRC/BAL in TESTING.md (do not commit WAVs) |

### Screenshots (emulator or unit LCD)

Capture into `media/` (see `media/capture-plan.json`). Minimum three:

| File | Must show |
|---|---|
| `media/ot-chooser.png` | FX SETUP chooser on VOID |
| `media/ot-page1.png` | Main page (BAL / RATE / COLR / …) |
| `media/ot-setup.png` | SETUP (MODE / ATK / WID / SRC) |

Then `capture.json` provenance + wire `access.screenshots`.

### CPU price + frame curve

Need `--base <identity from inventory>` and a short scene description.

```bash
BASE='<paste base identity>'
SCENE='void 0.1.0-experimental SHA 333dd706; pattern playing'
BASE="$BASE" SCENE="$SCENE" \
  ./sdk/octatrack/modules/void/evidence/unit-commands.sh price
```

| ID | Pass if |
|---|---|
| C1 | `evidence/cpu-price.json` written; `resources.cpuPrice` in manifest |
| C2 | `evidence/frame-cost.json` written |

### End stage 1

Undo trial / `device_undo`. Reload Part. Inventory == preflight. No Keep.

---

## Stage 2 — person only (after stage 1 all PASS)

Agent does not Keep or power-cycle. You do.

| ID | Do | Pass if |
|---|---|---|
| H1 | Listen 2–3 min, BAL mid, SRC LFO, musical settings | Usable scrape; no obvious clicks/dropouts |
| H2 | SRC TRCK on a dynamic loop | Noise opens with hits; quiet gaps stay quiet |
| H3 | Extreme FDBK+DRV then BAL 0 | No runaway on dry; no hung tone |
| H4 | Part save → change knobs → Part reload | Saved VOID settings restore |
| H5 | Project save → load | Same |
| H6 | **Keep** this package (explicit OK) → power cycle → load project | VOID present; sound matches |
| H7 | Beside your usual modules for one song | No surprise DSP FULL at one instance; note load |

Report outcomes to the agent for TESTING.md. Fault → fix → both stages again on a **new** SHA.

---

## Stage 3 — qualify Keep run (explicit OK; rewrites kept set)

```bash
./sdk/octatrack/modules/void/evidence/unit-commands.sh qualify
```

Paste into TESTING.md. Then fill `tests.qualification` from `evidence/qualification-fillin.md`,
run `npm run modules:generate`, doctor green, PR.

---

## Edge cases (must appear in the record)

| Touches | Ask on unit | Pass / note |
|---|---|---|
| FX slots + cores | FX1 and FX2; T1 and T5; two instances; edit one while other plays | P2–P4, I1–I2 |
| DSP load | One VOID + another FX; watch DSP FULL | I3 |
| Memory / pool | Largest set you care about (optional soak) | Note in TESTING |
| Mute | OTFX mute vs stock mute | I4 known issue |
| Persistence | Part / project / Keep+power cycle | H4–H6 |
| USB audio | MAIN+CUE rec for dropouts | A1–A3 |

---

## Software already done (do not re-litigate on unit)

- `verify.py` (incl. two_seeds)
- `evidence/performance.json` stamped on `c534edb6bf36…`
- `fx:audit` (aliasing fail intentional for noise; idle OK on TRCK)
- Packages at this version (USB bytes SHA `333dd706…`); full `octatrack:module-packages` import still needed before PR for tree fingerprint
