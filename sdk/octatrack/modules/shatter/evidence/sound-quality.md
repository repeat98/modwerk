# Shatter sound-quality results

Prior host DSP renders intentionally exceeded the alias limit at extreme drive, fold, clip, crush, feedback and limiter settings. This is the intended destruction sound. Idle output settled near -41.5 dBFS at that setting.

With nonlinear controls neutral and feedback at 64, tones stayed within the audit limits. Idle output reached 1 LSB (-138.5 dBFS). A separate DC run measured -58.8 dBFS after 1.5 seconds.

These are host-render results, not Octatrack measurements or a listening judgement. The generated signal files were removed from the module folder. `plan.json` retains their parameters; `npm run fx:audit -- plan <directory>` recreates them.
