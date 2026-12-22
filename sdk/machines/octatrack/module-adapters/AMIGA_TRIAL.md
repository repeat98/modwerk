# Amiga source hook on a RAM development base

Use the paired build for [Amiga 0.3.2-experimental](https://github.com/repeat98/modwerk/pull/3141). The ordinary catalog and base still use the published Amiga controller. The development build changes the feature ledger, restore policy and trust rows in a disposable checkout. No production package, site asset or firmware is published by this command.

## Build locally

Start in a clean checkout of `base/octatrack-next` with dependencies installed. Use the same Octatrack toolchain and local OS file as the regular base build. The builder reads the committed base revision and checks the paired module sources in the other checkout against `amiga-trial-inputs.json`.

```sh
# Use a new directory outside all Git checkouts.
TRIAL=$(mktemp -d)/amiga
python3 -B sdk/machines/octatrack/module-adapters/amiga_trial.py \
  --amiga /path/to/module-checkout --stock /path/to/OCTATRACK_OS1.40C.bin --out "$TRIAL"
cat "$TRIAL/pair.json"
```

The two passes link the development base with and without the controller rows. The new lease entry addresses can change Analog BD’s image digest. The builder checks that replacing those two call addresses reproduces the reviewed controller byte for byte and that the recipe has no other changes. The final link must keep the original layout. Each package must match its controller digest in the resulting binding.

## What changes during the trial

* Site 5 calls Analog BD and then Amiga when both are loaded. Analog BD can exit to the stock continuation. The loader requires Amiga’s entry to have no exit. The preprocessor returns so the base replays the displaced instruction and FLEX repitches the PCM.
* Feature 16 runs on both cores. Each uses 723 P words and X:$3700 through $383f (320 words). The claim starts after Analog BD and ends before the streaming buffer. The 24-word voice stride leaves space for register saves and tables.
* The controller takes one lease for the two segments. FLEX retains its ordinary CPU budget. The maximum measured DSP block in the Amiga interpreter was 8,662 instructions for 16 output samples. A record filled to its end runs 9,896 (619 a sample), so the package reserves 640 executed instructions per sample before the loader’s multiplier (1,120 cycles; 768 until 22 December 2026). Measure the actual cost on the unit.

## RAM only

Back up the project and use a scratch copy. Start from a confirmed Modwerk base with the developer USB bridge connected. Record the original module set and baseline before the trial. Use a project with an available FLEX track. Read [Octatrack driving](../../../../docs/OCTATRACK_DRIVING.md) first.

```sh
npm run device -- status
npm run device -- boot "$TRIAL/base"
npm run device -- status
# Compare the active base with pair.json before loading the trial.
npm run device -- test "$TRIAL/amiga.mwrm" --seconds 300
```

Choose AMIGA on one track, verify SRC and SRC SETUP, and play a familiar sample. Compare +12, short grains, SRR and LED, reverse, slices, loops, retriggers and parameter locks. Record sound, frame timing, skips, DSP load on both cores and FX headroom. Add tracks one at a time across the cores. Stop at a budget refusal. Record which pick was refused.

Before the timer expires, stop playback and return the trial tracks to FLEX. Let the test roll back, verify the original set and power cycle back to the installed base. Repeat the baseline. This development image exceeds the flash slot. Never flash it or use Keep with these packages. Release qualification is separate.
