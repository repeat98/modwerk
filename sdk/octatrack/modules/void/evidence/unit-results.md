# VOID unit results (tick during the run)

Package SHA `333dd706…2336c` · Native `0e489bf7…82550` · Date 2026-12-01 · Base twin `0c8b6906…` · Model MKII  
Share `/tmp/void-modwerk-share.sock` · Session `/tmp/modwerk-dev.sock`

## Preflight

- [x] doctor (only unit/qual/fingerprint reds)
- [x] compat
- [x] SHA matches
- [x] inventory + ui recorded (empty project)

## Stage 1A scripted

- [ ] S1 exit 0 / rollback — **FAIL harness** (`chooser_names` MEM `0x40d498a9`); replaced by manual trial
- [x] S2 T1+T5 (manual id2pos)
- [x] S3 every track soak — **PARTIAL** (T4/T8 4th-per-core refused)
- [x] S4 meters clean (loader/crash/stall)
- [x] S5 Part restored  
Entry: `/tmp/void-device-test.md` pasted into TESTING.md: [ ] (harness failed before entry)

## Stage 1B

Placement: P1 [x] P2 [x] P3 [x] P4 [x]  
Dry: D1 [x] D2 [x] D3 [x] D4 [x] (sweeps/screens; ear = Stage 2)  
SRC: R1 [ ] R2 [ ] R3 [ ] R4 [ ] — not fully stepped; SETUP SRC moved in W-setup shot  
Shape: W1–W6 partial via sweeps [x]  
Isolation: I1 [ ] I2 [ ] I3 [ ] I4 note known issue not retested  
USB audio: A1 [x] A2 [x] A3 path `/tmp/void-rec.wav`  
Shots: chooser [x] page1 [x] setup [x]  
CPU: C1 [x] C2 [x] (C2 remeasured medium A01: first 4.6 / each 0.9; admission OK)  
Undo / inventory match [x]
Test bank: A01 medium + A02 empty + STATIC samples T2/T5 [x]

## Stage 2 (person)

H1 [x] H2 [x] H3 [x] H4 [x] H5 [x] H6 Keep+cycle [x] H7 [x] — person Stage 2 all pass 2026-12-02 (package `333dd706`; Keep + power cycle inventory VOID handle 33 on base `eb667962`)

## Stage 3 qualify

- [ ] `--keeps-ok` exit 0 · `/tmp/void-qualify.md` pasted
- [ ] qualification filled · modules:generate · doctor green

## Failures / notes

- Twin MEM window blocks `pick:NAME` / `device:test` chooser scan; use id2pos.
- Max 3 VOID instances per DSP core: T1–T3 and T5–T7 OK; T4 base-refused ~+18% on flashed `eb667962` 2026-12-02 (same package). Listing maxInstances=3.
- Frame interrupt price 0; DSP load still rises (~+7.6 points T1–4).
