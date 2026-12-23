# Octatrack CPU and DSP handover · 23 December 2026

**Start here on another machine.** Use the released CPU voices as the reference. Keep every guard, the 90% new-selection DSP ceiling and the existing saved-set policy. The next experiment is the empty LFO dispatch path. The most useful module target is active FM rendering. No firmware or module was released in this work.

```sh
git fetch origin
git switch codex/ot-cpu-baseline90
nvm use 24
npm ci
H=docs/verification/2026-12-23-octatrack
python3 -B "$H/measurements.py"
```

The branch contains the [measurements and limitations](2026-12-23-octatrack-cpu-baseline.md), the offline tools here and the unchanged source at `2f95a7839`. Use a normal full clone with remote branches. If you have a single-branch clone, fetch the references in the table first. For new work branch off current `main` and remeasure any intervening changes. Preserve these revisions for comparison.

| Remote branch | Commit | Use |
| --- | --- | --- |
| `codex/ot-cpu-only90` | `2da16e16b` | First-interrupt correction, CPU FM idle routing, tests and draft 0.1.8 recipe |
| `codex/ot-dsp-archive90` | `48febe871` | Parked 0.8.11 Octatrack source and tests on `q/admit-cpu` at `1d79e7685` |
| `codex/ot-frame-evidence` | `2e79be1ec` | Held-frame results and diagnostic corrections |
| `handover/2026-12-22-octatrack-dsp` | `c73dc1620` | Previous handover, source branches, bench procedures and earlier trials |
| `q/fm-cx-dsp`, `q/grain-dsp` | `ba826fffa`, `a5f2456cc` | Earlier port and controller implementations |
| `q/syntiz-ungemach-dsp` | `4712c01b4` | Separate studies of SYNTIZ and Ungemach |

```sh
git worktree add --detach ../ot-cpu 2da16e16b
git worktree add --detach ../ot-dsp 48febe871
git show 2e79be1ec:docs/verification/2026-12-23-octatrack-held-frames.md
git show c73dc1620:docs/verification/2026-12-22-octatrack-dsp-handover.md
```

Both source branches are experimental. The committed base assets and published packages still describe the earlier releases. Use separate directories for the CPU and DSP variants of the FM draft. They share a version string and have different code. The recipe below builds the private CPU package and the startup-only development base independently.

## Where to resume

1. **Measure empty dispatch.** The stock, released 0.8.10 and startup-only development images used 14,046, 14,760 and 14,763 median ColdFire instructions per audio interrupt in emulation. The depth, destination and store paths at `0x4000d03e`, `0x4000d046` and `0x4000d07a` ran 24 times each and accounted for 216 + 96 + 96 extra instructions. Track source added 72. Inspect `sdk/machines/octatrack/events.py` and `sdk/machines/octatrack/elekloader/runtime_events.s`. Test the no-subscriber case only, with identical displaced stock behavior and full ordered fallbacks for predicates, installed handlers and changes of ownership. Compare counters, then measure on hardware. Instruction counts cannot predict cache cost.
2. **Profile active CPU FM.** On the MKII the private route saved 13.25 µs before the first note when both slots started on the Modwerk renderer. After a stock note most of that saving disappears. Comparable active medians were 168.91 and 169.19 µs. Profile the render loop, note start and release separately, then Grain. Keep the same playback history, starting slots and release control. Measure dense starts, multiple instances, tails, P-locks and MIDI stress. Check sound, persistence and both hardware revisions before considering a release.
3. **Keep the DSP voice ports parked.** On the final 0.8.11 development boot (`09e2f4416d3c83ba`), FM took 192.92 µs on DSP versus 167.99 on CPU and Grain took 198.97 versus 157.92. Both DSP versions peaked on the first window at 91.6% and 94.2%. Earlier instrumented Begin and End checks together cost 26.98 and 33.48 µs per audio frame after C01. The grouped checks and repeated-route experiments also lost time. Keep all ownership, lease, stack, header, slot, job, packet and recovery checks. Compare renderers within one boot.
4. **Keep CPU and DSP admission separate.** In the 0.8.11 archive new choices use 90% and saved sets 94%. T5–8 stock work has an 854-cycle floor plus at least 73 on each T7/T8 FX1 slot. The separate 95% proposal was never qualified. CPU FULL still has its own measured peak and reservation rules. CX OSC needs populated-pattern pricing and matched playback. Grain activation was corrected but it still skipped on C01. Amiga needs version review and matched trials. Analog BD remains blocked by stall 65. SYNTIZ and Ungemach need feature and DSP memory integration. The experimental owner waiver for five optimizations supplies no release evidence.
5. **Keep the remaining skip visible.** Initializing the clock on the first interrupt removed 159 apparent late entries. A separate fix in the 0.8.11 archive preserves learned timing on same-Part PLAY. C01 still produced six fallback calls at one timestamp on an unseen six-track start. The initial estimate was 123.6% against a 122% CPU peak limit. The DSP FM candidate reached 110.7% in one trial. Warm playback cannot establish first-frame safety.

## Reproduce the experiments offline

The host scripts generate no USB traffic. Use Linux or WSL with Git, Node 24, npm, Python 3, GNU C++ and the repository's m68k-elf toolchain. This bench used Node 24.21.0, Python 3.14.4, GCC 15.2 and m68k-elf GCC 16.2.0. Use the repository SDK setup for Python dependencies, including Unicorn 2.1.4 for ColdFire tests. Use fresh private directories for upstream tools. The Octabam driver and vendor pins are from 12 October. The original host's outer checkout had since advanced to `f7d729066`. The pinned blank-card generator produced the same image as the newer one.

```sh
LAB="$HOME/ot-pickup"
mkdir -p "$LAB"
export KIT="$LAB/elekloader" OCTABAM="$LAB/octabam"
git clone https://github.com/irpina/elekloader.git "$KIT"
git -C "$KIT" switch --detach 3b31ef3c0e43c810e3acd0be6257e2484b20fc40
git clone https://github.com/sambanks/octabam.git "$OCTABAM"
git -C "$OCTABAM" switch --detach 0ac7db50cff6b17a2dfee2cba2ba001e13bfaec3
(
  set -e
  cd "$OCTABAM"
  bash scripts/vendor.sh mc68k dsp56300
  cmake -S tools/emu/ot_emu -B out/emu -DCMAKE_BUILD_TYPE=Release
  cmake --build out/emu --target ot_emu dsp_asm -j 3
)
export ELEKLOADER_DSP_ASM="$OCTABAM/out/emu/dsp56300/dsp_host/dsp_asm"
export STOCK="$HOME/.cache/modwerk-local/firmware/OCTATRACK_OS1.40C.bin"
python3 -B "$H/build.py" "$LAB/inputs"
python3 -B "$H/profile.py" "$LAB/inputs" "$LAB/trace"
```

Supply your own OS 1.40C file privately. For packages alone, run `python3 -B "$H/build.py" "$LAB/voices" --packages-only`. Each output directory must be new. The build uses a disposable local clone and runs `npm ci` there. Only that copy receives the two startup files and the private controller relink. It checks both FM hashes, stock and released MAIN hashes, the development identity and MAIN hash. See [builds.json](2026-12-23-octatrack/builds.json). **Never flash the development image.** Its packed size exceeded the slot by 3,468 bytes.

The profiler builds the pinned host driver, generates an empty FAT card, checks transport and 4,800 complete interrupts per image, then accounts for each dispatch site. The synthetic card matched all three historical medians and maxima and all four net costs. Empty-card timing changes a few individual instructions. The mean tolerance is 0.01 instructions per frame. [Historical means](2026-12-23-octatrack/emulator.json) use the original private fixture. The scripts require no project, card image, device dump, built firmware or bridge configuration from the original host.

## Measurements and checks

- [Idle windows](2026-12-23-octatrack/data/cpu-only90/idle.csv), [CPU windows](2026-12-23-octatrack/data/cpu-only90/windows.csv), [dispatch](2026-12-23-octatrack/data/cpu-only90/dispatch.csv) and [nearest code labels](2026-12-23-octatrack/data/cpu-only90/emulator-sites.csv) accompany the [baseline](2026-12-23-octatrack-cpu-baseline.md). The last 77 active windows covered 124,282 frames without new skips, late waits, sheds, refusals, crashes or stalls. This was a muted timing run.
- [Frame fallbacks](2026-12-23-octatrack/data/frame-skips-90/guard-comparison.csv), [early notes](2026-12-23-octatrack/data/frame-skips-90/notes.csv), [handoff trials](2026-12-23-octatrack/data/handoff90/windows.csv), [Begin and End](2026-12-23-octatrack/data/start-step90/handoff.csv), [detail](2026-12-23-octatrack/data/start-step90/detail.csv) and [post-C01 history](2026-12-23-octatrack/data/start-step90/history.csv) cover progressively different controls.
- [Persistent load](2026-12-23-octatrack/data/stock-load90/windows.csv), [FM idle and controller](2026-12-23-octatrack/data/fm-idle90/windows.csv), [final DSP versus CPU](2026-12-23-octatrack/data/fm-frame90/windows.csv) and [track peaks](2026-12-23-octatrack/data/fm-frame90/track.csv) contain the earlier matched runs. The last two use `active` for the previous controller, `hooks` for dispatch alone and `voice` for dispatch plus sender.
- The CPU source passed 23 machine-event tests and 21 FM tests. The reference SDK rerun passed 220 jobs with 1,287 cases executed and 79 skips. An unrelated `src/App.results-scroll.test.ts` timeout remained. The CPU draft fails `npm run check` on Synth version approval and a changelog ahead of the catalog. The archived integration fails the Amiga version approval. Leave those checks in place. The FM draft still needs pricing, UI evidence, benchmarks, qualification and a coordinated package and catalog update.
- The MKII returned to the installed 0.8.10 USB Audio off build `0541c8f4461502ac` with 23 original modules, stopped on C04 T4. All four saved and working Parts and C01–C04 matched before the return. The Part clipboard was replaced with Part 3. Two USB reconnect failures required power cycles. The cause remains open. No save or flash was performed.
- **Avoid the forced-delay experiment.** Holds of 363, 330, 290, 240 and 190 µs all stalled, including the 190 µs repeat after 119 delays. See stalls 68–72 on the evidence branch. A skipped frame can produce a full-scale burst. Reconfirm a muted bench and session-specific permission before any further hardware work.

## Optional exact historical integration

The DSP archive keeps the Octatrack source on its existing dependency branch, leaving unrelated Rytm and app differences out of the commit. To reconstruct the original worktree contents including those differences and the new test, run this from the handover branch in a **new disposable checkout**. The resulting tree was compared with the original using separate Git indexes. This reconstructs tracked content and the new test, without the old staging split.

```sh
(
  set -e
  H="$PWD/docs/verification/2026-12-23-octatrack"
  TMP=$(mktemp -d)
  git clone --local --no-checkout . "$TMP/source"
  cd "$TMP/source"
  git switch --detach 48febe871a47057cd71cc8e8430b0e91ed345efb
  git restore --source=eff1044ceb5dc85c121ae892549412568b1be518 --staged --worktree --pathspec-from-file="$H/original.paths"
  git restore --source=ba826fffaf691176edb7d393125b39e441831077 --staged --worktree -- changelog/2026-12-22-octatrack-write-lease.md
  test "$(git write-tree)" = 58d8810967803dae89a6c666deb7950d1e21bc3f
  pwd
)
```
