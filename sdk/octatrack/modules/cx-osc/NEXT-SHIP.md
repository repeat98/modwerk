# CX OSC: listing status and next checks

CX OSC `0.1.0-experimental` is listed on `base/octatrack-next` (Octatrack base 0.8.7). PR #2293 remains a draft pending first-release review and the checks below.

## Recorded

- Base FM take hooks 69–90 replace the old shared engine detours. `modules:compat` reports 0 problems with empty `relations[]`; the configurator still declares `conflicts: ["synth"]` until both machines run together on hardware.
- Owner waived `release-cost` for this release. Approval: `sdk/approvals/cx-osc-build-approval.json`.
- Medium-pattern price run: package `24712ac8509ece68048eff8ea503ea90e15b7643649d880e01a227c5ce701fce`; at rest +0 frame / +0.1 CPU; first instance 101.5% of a frame. Full curve: `evidence/frame-cost.json`.
- Earlier unit trial, stress run and three hardware LCD captures are recorded in `TESTING.md` and `evidence/`.

## Still open

1. Run CX OSC beside FM Synth on the hook build. Keep the configurator conflict until that run proves coexistence.
2. Complete listening and MIDI chromatic soak.
3. Test Keep and power-cycle persistence on the listed package.
4. Run `npm run module:doctor -- cx-osc --release`, `npm run pr:ready`, then confirm CI and first-release review.

The December 4 cost waiver covers only `release-cost`; it does not waive hardware coexistence, listening, MIDI or persistence checks. The measured at-rest result depends on #2603, so this listing must stay on `base/octatrack-next` until that base reaches `main`.
