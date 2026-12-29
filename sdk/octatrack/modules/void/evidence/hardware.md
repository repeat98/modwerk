# VOID 0.1.0-experimental: hardware report

Functional Stage 1 on USB, 2026-12-01. Stage 2 Keep / power-cycle / listening left for the submitter.

- **Unit:** Octatrack MKII, OS 1.40C. Agent session for ilia-murzinov over USB.
- **Base:** flashed `eb6679620d0c9ed7`, RAM twin `0c8b6906b80812ae` (`pr2352-hooks-audio-exact-b-20261130`).
- **Package:** `public/octatrack-modules/void/0.1.0-experimental.mwrm`, SHA-256 `333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c`, FX2 id `0x21` (effect 33), 1266 DSP words, 375 modeled cycles, state 132.
- **Scene:** empty project bank A Part 1; A01 medium (T1/T2/T3/T5/T6/T7 steps 1/5/9/13, STATIC samples on T2+T5); A02 empty.
- **Source pin:** sambanks/octabam `8302560f08625bcf2d86f9cb3c4fd38d11e45cf5` (`modules/void`), Modwerk id `void`.
- **Tester:** ilia-murzinov (agent Stage 1).

| Step | Result |
| --- | --- |
| Trial install of published `.mwrm` | Pass (loader 74/74, inventory VOID) |
| Place FX1 + FX2, T1 + T5, two cores | Pass via id2pos LEVEL (pick:NAME blocked by twin MEM on stock FX names at `0x40d498a9`) |
| Three instances per DSP core | Pass; fourth (T4) base-refused ~+18% on 2026-12-02 flashed base (T1–T3 and T5–T7 OK) |
| Knob sweeps + LCD shots | Pass (`media/ot-chooser.png`, `ot-page1.png`, `ot-setup.png`; replaced on 28 December 2026) |
| USB MAIN+CUE rec 6 s | Pass; scrape audible; 0 dropouts (click gate fires on noise) |
| `device:price` at rest / in use | Frame interrupt +0; DSP T1–4 +7.6 in use (`evidence/cpu-price.json`) |
| Instance curve T1,T3,T6,T7 on medium A01 | first 4.6, each 0.9, rest 0; stock alone 84.4 % (`evidence/frame-cost.json`) |
| Admission empty A02 + medium A01 | Admitted; 0 dropped; 0 stalls |
| Undo / recover | Pass; inventory `[]`; Part DELAY restored |
| `device:test` scripted harness | Fail on MEM window (`chooser_names`); replaced by manual trial above |
| Keep, power cycle, ear listening | Not run (Stage 2) |

## Limitations

- Twin MEM window blocks `pick:NAME` / harness chooser scan; placement used id2pos FX2 row 15.
- No Keep and no power cycle on this package: reboot persistence and saved-Part reload with VOID not proven here.
- Listening taste is Stage 2.
- Known issue: AB/CD and EXT deferred; Mute Modes OTFX may leave scrape when muted.
