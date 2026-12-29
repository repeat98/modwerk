# The checks

What `npm run check` runs for your change, what its lines mean, what CI runs beside it, and how to add a check. The table of checks is `scripts/checks.mjs`; the switches are `scripts/check-policy.json`. When this guide and the code differ, the code is right: fix this guide.

The speed-ups weaken no gate: a switch that would change what blocks a merge ships at today's behaviour (see [the policy file](#the-policy-file)). Editing a check, gate, test or workflow to make a run pass is refused ([AGENTS.md](../AGENTS.md)); a wrong check is fixed in its own `Fix:` pull request.

## Which command

- `npm run check -- --base origin/main` runs the checks your branch reaches. Without `--base` it runs everything.
- `npm run pr:ready` runs the contract part of that (`--part contract`; see [Parts](#parts)), plus what only a ready pull request owes ([DEVELOPER_WORKFLOW.md](DEVELOPER_WORKFLOW.md#make-it-mergeable)). CI runs the suites when you push; `npm run pr:ready -- --full` runs them on this computer first. Run it last, before you push or mark ready.
- Between fixes, run the command a failed check prints: `npm run check -- --base <commit> --part <part> --rerun-failed`. It carries what passed (see [Rerun](#rerun)). A bare `--rerun-failed` carries nothing across a different base or part, so copy the printed command.
- `npm run build` builds the site with every sleeve rendered fresh. The check's own bundle step reads the sleeve cache (see [Caches](#caches)).

A check that hangs or looks stuck is probably waiting for a slot: another session's check is running on the same computer (see [Several sessions](#several-sessions)).

## What a run runs for which change

The planner (`scripts/pr-check-plan.mjs`) reads the changed paths against the base and names the areas they belong to. Each area selects steps; the union runs. A deleted file, a path no area names, a gate script (`VERDICT_FILES` in `scripts/checks.mjs`, which holds the planner and the workflows) and a path listed in `FULL` in `scripts/pr-check-plan.mjs` (settings, scripts no area names, test vectors, news and announcement files, and a few files under `public/`) plan the full check. Before the replay, `pr:ready` names new paths with no area or `FULL` entry. CI checks every tracked path in `scripts/ownership.test.mjs`.

| Area | Example paths | Runs |
| --- | --- | --- |
| release note | `changelog/*.md` | the changelog and board checks, and the tests |
| documentation | `docs/**`, `*.md`, skills | the documents check, the licence, machine and module gates, and the tests that read documents. No shards, no SDK suite |
| styles | `src/**/*.css` | the bundle and the tests |
| site assets | images, fonts and audio under `public/` and `src/`, `public/_headers`, `index.html`, outside the module folders | the bundle and the tests. `public/auth/NOTICE.txt`, `public/machines/*.m4a` and `public/octatrack-base-packages/*.mwrm` are in `FULL` and plan the full check |
| frontend | `src/**` components and pages | lint, typecheck, the bundle, the Vitest files your change reaches. A path the module gates read (`src/engine`, `src/catalog`, `src/config`, `src/devices`) also runs the module gates, the draft doctor and the SDK suite |
| tests | `*.test.ts`, `*.test.mjs` | lint, typecheck, the changed test files |
| database | `migrations/**` | the tests that read the schema, in two shards |
| worker | `server/**`, `worker.ts` | lint, typecheck, Vitest in two shards |
| repository tools | the bot and workflow scripts | lint, the licence check, the tests that read them |
| desktop | `desktop/src/**` | lint and the tests |
| release | `src/release/**`, the author-update and release scripts | lint, the licence check, the tests, and the SDK suite in two shards |
| site tooling | `scripts/module-pages.*` and the page renderers | lint, typecheck, the bundle, the pages test |
| module | a module folder, its packages, `src/catalog/**` | the module gates, the draft doctor, Vitest shards, the SDK suite in two shards, the bundle. A module's media, presentation, evidence, README and release notes are documentation within it: the gates, the bundle and the doctor's tests, without the shards or the SDK suite |
| tooling | the module and base scripts | as a module, plus lint and the doctor's own tests |
| full | the gates, the table, the planner, workflows, `package.json` | everything |

The plan's fields are `full`, `docs`, `docContracts`, `metadata`, `native`, `sdk`, `inline`, `parts`, `bundle`, `lint`, `lintFiles`, `types`, `doctor`, `doctorTooling`, `guides`, `licenses` and `gateTests`. The planner decides what runs, not the table: `plannedSteps` in `scripts/pr-check-plan.mjs` lists, for each of these fields, the steps it selects, and `scripts/check.mjs` runs them. A row's `covers` globs in `scripts/checks.mjs` are the table's copy of that decision, which `scripts/checks.test.mjs` holds to name at least every path the planner selects the step for. They also decide which steps `--rerun-failed` reruns and plan a row's `gateTest` (see [How to add a check](#how-to-add-a-check)). A `covers` that the planner does not know selects nothing.

### See the plan for your branch

```bash
node scripts/pr-check-plan.mjs --base origin/main --head HEAD --sdk-shards 2
```

It prints the parts CI would start (`parts=[...]`), then `modules=`, `windows=`, `elemod=` and `logger=`. `--sdk-shards 2` is what CI passes. It exits 1 for an empty plan. If the base is not an ancestor of your head it says so before it prints; merge main first. The first line of `npm run check` is the same decision: `PR check scope: ...`.

The Vitest shards `test:1/2` and `test:2/2` are in `parts` unless the plan is documentation-only or `inline`, whose Vitest files run inside the contract job. The SDK shards follow `sdk` alone: an `inline` plan that reaches the SDK suite (the author-update and release scripts) still lists `sdk:1/2` and `sdk:2/2`.

## Parts

CI runs one check as several jobs; `--part` runs one of them.

| Part | Runs |
| --- | --- |
| `contract` | everything except the two long suites: the gates, generate steps, lint, typecheck, bundle, the draft doctor and, for an inline plan, the tests |
| `test:<i>/<n>` | shard `i` of `n` of the Vitest suite |
| `sdk` | the whole SDK suite (`npm run sdk:check`) |
| `sdk:<i>/<n>` | shard `i` of `n` of the SDK suite: `sdk:check --shard i/n` |

Without `--part` a local run does all of them. `MODWERK_GENERATE_ONLY=1` is refused for the contract part and for a run without a part; CI sets it only on the suite jobs' step, where it reaches `modules:generate` alone.

### Rerun

A run writes what passed to `modwerk-check-last.json` in the Git directory. `--rerun-failed` carries a step as passed only when all of this holds:

- the base commit, ref, part, kind (check or build) and draft flag are the same as in the last run;
- the tree of the last run is still there, and no path the step covers has changed since;
- no path the plan treats as full changed since.

Steps that write files (`prepare`, `licenses:generate`, `machines:generate`, `modules:generate`) always run. When nothing can be carried it says `Nothing to carry from the last run (...): running every check.` When it carries, it says `Rerun: X passed in the last run and did not run now. Run the full check (or pr:ready) before you push.` A carried step is not a fresh pass: `pr:ready` never carries from the record.

## What a run prints

Each step prints `Starting X`, then `X: passed (Ns)`, `X: FAILED (Ns)` or `X: skipped (reason)`. The closing lines:

- `Seconds per step (wall, then CPU...)`: wall seconds and the CPU of the step and every process it waited for. Under a lease it adds `declared N MB`.
- `Budget: <step>: ...; see docs/CHECKS.md`: the step's count does not meet the table (`units` of its row), in one of three forms: `<count> <unit>, at most <allowed> allowed (<formula>)` (more work than the table allows for this change), `<count> <unit>, exactly <allowed> allowed (<formula>)` (a unit the table pins to a number) and `the step ran and counted no <unit> (<formula>)` (the step never called `count`, so a check that stopped counting does not pass). A count that cannot be judged is a `Budget:` line too (`cannot work out the allowed count`, `counted under <step>, which is not among the steps that ran`). Under `"budget": "report"` the lines are followed by `Budget lines are reported, not failed, while scripts/check-policy.json sets "budget" to "report".` and fail nothing. Read one as news: a step now does more work than before, or the table is wrong.
- `Headroom: <step> counted N <unit> of at most CAP (P %); see docs/CHECKS.md`: a count passed 70 % of its allowance. It fails nothing; look before the next change tips it.
- `Not run here, runs in CI job <job>: <step>`: this computer does not run the step (it needs the pinned image, Windows, or a toolchain you do not have); CI does. `Not run anywhere for this PR: <step>` means no job runs it for this change.
- `Owed before ready (N):` followed by findings a draft may still owe; see [Draft owed](#draft-owed).
- `scope shadow: differs (...)`: see [Scope](#scope-one-switch-two-views).
- The verdict: `Check passed in Xs, with N owed before ready and M not run here` or `Check FAILED in Xs` (a build says `Build ...`, a documentation-only run `Documentation check ...`, a waiting run adds `(including Ns waiting for a slot)`). A failed one is followed by `Failed: <steps>` and each step's first error, or `Stopped before it finished: no check failed.` for a run cut short. Before it, a local failure prints `Between fixes, <command> reruns what failed and what your change since reaches.`
- `Full check took Ns. After a small fix, <command> skips checks that already passed.` (a passing run of two minutes or more with a base, never a rerun).

A test that failed in the full run and passed alone prints a flaky-test warning (`Failed in the full run and passed alone...`). Do not retry until green: read what it shares with the other tests.

A problem about a module outside your change ends with `(not from your change: main is broken or the branch is behind)`. Merge main, or leave it to whoever broke it. Under the shipped scope it still fails your check.

### Draft owed

A draft judges release evidence leniently, because its evidence comes from the unit test that comes after the work ([DEVELOPER_WORKFLOW.md](DEVELOPER_WORKFLOW.md)). A finding of an owed kind is printed, not failed:

```
Owed before ready (2):
Release evidence still to come (draft): ...
```

In CI the same finding is a warning titled `Release evidence still to come`. Marking the pull request ready judges everything in full. The kinds are in `scripts/owed.mjs`: `qualification`, `module-cost` and `procedure-record` are lenient on every draft; `cpu-price`, `testing-md` and `board-claim` only when `"draftOwed"` is `true`. Nothing else becomes owed.

### Scope: one switch, two views

`"scope": "library"` judges every module folder, as the gates always did. `"scope": "changed"` judges only the changed modules and the ones whose `conflicts` or `requires` name one. Under `library`, the module gates also compute the changed set beside the full run; when a problem is found only in a module outside it, it ends with the `not from your change` words and one line `scope shadow: differs (...)` says so. The line is information, never a failure by itself. `scripts/modules.mjs` prints it, and `scripts/module-compat.py` prints it to stderr.

## CI jobs

`.github/workflows/module-pr.yml` runs these jobs. Every job needs only `scope`, so they start together.

| Job | What it does |
| --- | --- |
| `scope` | Reads the live draft flag with `gh pr view`, runs the planner with `--sdk-shards 2`, and publishes the plan (pages-run, draft, modules, windows, elemod, parts, logger, sdk). |
| `module-contract` | `npm run check -- --base "$(git rev-parse HEAD^1)" --part contract`. |
| `module-suites` | One leg per part the plan names: `module-suites (test:1/2)`, `(test:2/2)`, `(sdk:1/2)`, `(sdk:2/2)`. |
| `module-paths-windows` | Two legs, `module-paths-windows (1/2)` and `(2/2)`: `modules:check` against the exact base, the junction test and `sdk:check --shard 1/2` on leg 1, `sdk:check --shard 2/2` on leg 2. Not run through `scripts/check.mjs`. |
| `core-logger-host` | The host test of the runtime logger. |
| `elemod-source` | The Elemod packages compiled twice from source without network, credentials or firmware, and the release exports checked to reproduce. |
| `octatrack-source` | The Octatrack packages rebuilt from source in the pinned image. |
| `coldfire-cases` | The ColdFire test cases, with and without the toolchain (see [ColdFire cases](#coldfire-cases)). |
| `module-pr-ok` | Runs always and judges the others (below). |

`module-pr-ok` is the check the main ruleset requires, beside `describe`. It needs every job above (`scripts/workflow-rules.test.mjs` runs its script on every combination) and fails unless:

- `scope` and `module-contract` succeeded;
- every other job succeeded, or was `skipped` where the plan says it does not run for this change;
- the draft flag is there: `scope` reads it with `gh pr view`, and a read that fails (a rate limit, a token that cannot read the pull request) judges the pull request as ready for review, with a warning, so only a missing flag fails. A run that checked a draft while the pull request is ready now says `This run checked the PR as a draft, but it is ready for review now. Push, or close and reopen it, for the full check.`

A `cancelled` job prints `Superseded by a newer push or event; this run does not count.` and fails; with no newer run, a job ran out of time: rerun the failed jobs. The job names the first failing job: `Fix this first: <job>`. One refusal in a gate can turn more than one job red, because the suites no longer wait for the contract job; fix the first one it names and look again.

Of the caches, a pull request job saves only the Docker layers of the pinned toolchain image, from `elemod-source` and `octatrack-source` under their own scope (`source-tools`); `coldfire-cases` only reads it, and no other job saves one (see [Caches](#caches)).

## Caches

- **Sleeves.** The check renders the module sleeves for the bundle. `scripts/sleeve-cache.mjs` keeps each rendered card under `<key>-<sha256 of the JPEG>.jpg`, where the key covers the SVG, the render recipe, the renderer's versions, the platform and the code that draws. The folder is `node_modules/.tmp/sleeves` in CI and `<git common dir>/modwerk-cache/sleeves` elsewhere, shared by every worktree of a clone. `MODWERK_SLEEVES` is unset (render every sleeve, write the entries, prune what is unused) or `cache` (read, render the misses); any other value is an error. The check's bundle uses `cache`; `npm run build` and the deploy render fresh. A render over its CPU cap (2,000 ms here, 6,000 ms on CI) is reported, and fails only under `"sleevePrice": "fail"`.
- **The base snapshot.** The gates read the base through `scripts/base-snapshot.mjs`: a fixed number of Git processes (one `ls-tree`, one `cat-file --batch`, one diff, one `ls-files`) instead of one per module. The budget test holds this at 30 processes or fewer.
- **CI caches.** A pull request only restores the caches (`actions/cache/restore`: ESLint's, the SDK times file, `node_modules/.tmp`, Vitest's); main's `pages.yml` saves them, so a pull request never saves one of these. The two source jobs (`elemod-source`, `octatrack-source`) are the exception: they save the toolchain image's Docker layers under the scope `source-tools`. A run whose keys main has not saved yet starts cold and is slower, not wrong.

## The policy file

`scripts/check-policy.json` holds seven switches. `scripts/check-policy.mjs` refuses an unknown key, an unknown value and a missing key, and says what to set. Every switch ships at today's behaviour; flipping one is a one-line change, made by the owner after the evidence in the right column.

| Key | Values (shipped first) | What flipping changes | What must be true first |
| --- | --- | --- | --- |
| `scope` | `library`, `changed` | Gates judge the changed modules and the modules that name them, not the library. A module broken on main stops blocking other pull requests, and the gates stop growing with the library. | A few weeks of runs without a `scope shadow: differs` line (main stayed clean), and the owner's decision that a module broken on main may stop blocking unrelated pull requests, because main alone catches it. |
| `draftOwed` | `false`, `true` | A draft owes its missing CPU price, `TESTING.md` for the version and board claim instead of failing. A ready pull request is judged in full either way. | Nothing in the code. It is the owner's call that a green draft may lack them. |
| `hostTestCap` | `report`, `fail` | A module's own host test over its CPU cap (10 s here, 30 s on CI) fails that module's pull request. Exceptions live in `HOST_TEST_CAP.exceptions` in `scripts/checks.mjs` and can only shrink. | Every test named on the `Module host tests: ... cap 10 each; ...` line is fixed or listed as an exception. |
| `sleevePrice` | `report`, `fail` | A sleeve render over its CPU cap fails the build in the check. | A clean run on the CI runner and on a 16 GB 8-core Mac with no render over the cap. |
| `budget` | `report`, `fail` | A `Budget:` line and a failing budget test fail the check. | `scripts/check-measured.json` re-recorded on the computers that run the check (see [`--record`](#record)), so no budget shape is over its budget on its own figures (`--report` shows each shape against its budget), and decision D3 answered: today every whole check and every CI SDK part prints `Budget: sdk:check: ... pairsInTests, at most ... allowed` (24,512 counted here, 21,586 on CI, 8,778 allowed), and a run with no base prints `Budget: modules:check: the step ran and counted no gitSpawns`. The budget test and `--report` pass without those lines, so under `fail` the checks go red where the test stays green. This is not a one-line flip until both are settled. |
| `selectionShadow` | `off`, `report` | `report` computes what a test selection would have run, beside every run with a base, and prints it. Nothing is skipped. | Nothing; it only costs the computation. Using a selection for real is separate work, judged on the shadow's `--report` (see [Test selection](#test-selection-shadow)). |
| `sessions` | `slots`, `shared` | `shared` leases memory per check instead of counting heavy checks. | A whole check's lease must be small enough that two checks fit in the memory a computer has free. On a 16 GB 8-core Mac a whole check leases more than is free beside another, so `shared` runs checks one after the other where `slots` runs two together. |

## How to add a check

1. **The row.** Add it to `CHECKS` in `scripts/checks.mjs`. `scripts/checks.mjs` imports nothing, so the planner, the entry point and the tests can all read it. A row has:
   - `id`: the npm script, or a name for a step that is not one (`ci:...`, `base:size`);
   - `class`: `pr` (correctness of changed paths; red blocks the pull request), `owed` (evidence or a claim a draft may still owe), `release` (verifies what ships; main runs it), `library` (whole-library integrity that runs only when a check, the table or a budget changes), or `report` (prints and records; never changes the verdict);
   - `covers`: globs of the paths the step reads. `**` crosses folders, `*` stays in one, a leading `!` takes paths out again, and the last matching glob decides. They do not make the planner run the step (step 2): `scripts/checks.test.mjs` holds them to name at least every path it plans the step for, `--rerun-failed` reruns the step when a covered path changed, and a row's `gateTest` is planned when they match;
   - `scaling`: how its work grows with N modules, for the whole library and for the changed modules only: `1`, `changed`, `N` or `N^2`;
   - `units`: what it counts while it runs and the count allowed per scope, an expression of `N`, `changed` and its other counts, an upper bound when it starts with `<=`;
   - `perUnit`: the CPU price of one unit in milliseconds and the cap above which the run fails;
   - `memoryMb` (and `memoryPerWorkerMb`, `memoryPerJob`): the step's measured peak plus 25 %, rounded up to 100. A step that runs inside the entry process declares none;
   - `twinOf`: for a step only main or one CI job runs, the pull-request step that checks the same thing;
   - `gateTest`: a test file that is itself a gate, planned whenever its `covers` match.
2. **Plan it.** Add the step id to the `runs` map of `plannedSteps` in `scripts/pr-check-plan.mjs`, with the plan field that selects it, and the same selector to `PLANNED` in `scripts/checks.test.mjs`; a step the entry point runs also needs its place in `scripts/check.mjs`, and a `ci:` row names what its job starts in `commands`. A row with no `runs` entry is never planned (only the `UNCONDITIONAL` steps and a row's `gateTest` are): the step then does not run in `npm run check`, `pr:ready` or CI, and nothing fails.
3. **Count its work** where it does the work: `count('gitSpawns')` from `scripts/work-units.mjs` (`work_units.py` in Python), one call per unit, or `count('pairs', 2278)` for many at once. The entry point names a file in `MODWERK_WORK_UNITS` and the step in `MODWERK_WORK_STEP`; a step's children count under the step. A count above its allowance fails (or is a `Budget:` line under `report`). A step that starts one Git process per module again is found in the pull request that adds it.
4. **Cover it with a gate test.** Give the row a `gateTest`, or a test of your own that fails when the check is wrong.
5. **Measure it.** `npm run check -- --base origin/main --record <step>` (see [`--record`](#record)) writes its seconds, CPU and memory into `scripts/check-measured.json`. A `ci:` job has no `--record`: enter its seconds from the job's time.
6. **Budget.** If the step belongs to a shape in `scripts/check-budgets.json`, it shows in that shape's figure after step 5. A planned step with no figure is a `Budget:` line.
7. **Run `scripts/checks.test.mjs` and `scripts/check-budget.test.mjs`.** The first requires well-formed rows, a row for every step the entry point runs, memory declared as an upper bound of what was measured, a row (or a `MAIN_ONLY` reason) for every `npm run` in `pages.yml` and `module-pr.yml`, and `VERDICT_FILES` to match what the planner plans a full run for. The second holds `QUADRATIC_WAIVED` and the host-test exceptions to what the base had: both lists only shrink.
8. **A new tracked path needs an area** or an entry in the full list (`scripts/ownership.test.mjs`).
9. **A new import in a gate** needs a `GATE_INPUTS` entry: `scripts/gate-closure.test.mjs` walks the gates' imports. Do not write `import (` in a gate file's comments; the walk reads them.
10. **Say so in the pull request:** which check, which class, what it covers, what the measured row says.

`scripts/checks.mjs`, `scripts/check.mjs` and `scripts/check-entry.mjs` are verdict files: add or fix a check in a `Fix:` pull request of its own, outside a module release.

## The budget test and probe

The row `test:check-budget` (class `library`) runs `scripts/check-budget.mjs`. It judges the checks themselves: the time and work a pull request of a given shape costs, against `scripts/check-budgets.json`. The shapes are a one-module change (`module.ci`, `module.local.contract`) and a site change (`site.ci`, `site.local`), on CI and on this computer. Each has `pr` (a pull request `scripts/pr-file-lists.json` records the changed paths of), `place` (`ci` or `local`), `part` (`whole` or `contract`), `seconds`, `cpu`, `target` and `measured` (where the figure came from); the static part refuses a budget above its target. Two optional fields say what a recorded path list cannot: `removed` (paths of the list the pull request deleted; a deletion plans the full check, with lint) and `selected` (a local shape whose test step runs a selection: the files, seconds and CPU of that run, which price the step instead of the whole suite). A shape adds its steps one after another, so its sum is above the wall time where steps overlap (typecheck, lint and the bundle), and a CI shape sums only the slowest job's steps, without set-up, the scope job or the wait for a runner: the two `ci` budgets are advisory, not a guard on push to verdict.

It has two parts:

- **The static part** runs every time the row is planned. Each shape adds up the seconds `scripts/check-measured.json` holds for the steps its plan runs and must stay within its budget; the budget must stay within its target; a planned step without a figure is named; a count that grows with the square of the library is waived or a problem; `QUADRATIC_WAIVED` and `HOST_TEST_CAP.exceptions` hold nothing the base did not have (both lists only shrink); every file the module gates import plans this test.
- **The probe** runs only when a covered path (the row's `covers`) or a file the gates import changed against the merge-base, or when there is no base. The base is the merge-base with `upstream/main` when an `upstream` remote exists, else `origin/main`. It needs `node_modules` and Python 3.12, and works in a scratch worktree. There it makes a change no gate judges (under `changed` and under `library`), a release-shaped change to one module, and a documentation change to one module, and runs `modules:check` and `modules:compat` with the observers on. What the gates really start and open must meet the table's formulas: where a row declares none, at most 30 Git processes, and under `changed` no module folder opened beyond the changed ones and those that name them; and never more than the gate counted itself. `scripts/changed-modules.mjs` must not answer `all` for these changes. On a local computer a gate's CPU per module on the whole library must stay within three times what `check-measured.json` declares.

```bash
node scripts/check-budget.mjs [--base <commit>] [--json]
node scripts/check-budget.mjs --probe [--keep] [--json]
node scripts/check-budget.mjs --report
```

`--keep` leaves the scratch tree until the next probe. `--report` prints each shape against its budget, the unit prices, and what a module costs now and at 1,700 modules. The lines the test prints:

- `Waived: <step> grows with the square of the library under "library", until decision <D> (QUADRATIC_WAIVED in scripts/checks.mjs)`: a count that grows with the square of N is held by a waiver, and a waiver can only shrink.
- `Probe, <shape>: ...`: what the probe saw, step by step: seconds, CPU, processes watched, and each unit observed against counted and allowed.
- `Counted (<shape>): ...`: what `npm run check` would print from the gates' own counts for that change.
- `Differs: <step> counted N <unit> and was seen doing M`: the gate counted more than the observers saw. Look at the count; it is not a failure.
- `Budget: ...` and `Headroom:`: a shape or a count is over, or near, its figure.

The observers are `scripts/observe-units.mjs` (Node, loaded with `--import`) and `scripts/observe_units.py` (Python, an audit hook loaded by `sitecustomize`); `MODWERK_OBSERVE` switches them on and `MODWERK_OBSERVE_ROOT` names the root paths are relative to. They record each process a step starts and each module folder it reads, whatever the step counted. In the table, the constant `K` of `gateRunsInTests` is the number of whole-gate runs the tests of a step start (`constants` of the rows `test` and `sdk:check`). The `pairsInTests` bound of `sdk:check` is over its allowance and is reported, not failed.

`"budget": "fail"` makes the findings fail the row; at `report` they are lines. Do not flip it before the measured figures are re-recorded on the computer that runs the checks (`check-measured.json` does not say which computer measured a figure), nor before the two `Budget:` lines the [policy table](#the-policy-file) names are answered: the budget test passes without them, and every whole check and CI SDK part prints them.

## SDK shards and weights

`npm run sdk:check` runs every SDK test file as a job: Python tests under `sdk/tests` and each module's own host tests.

```bash
npm run sdk:check -- --shard 1/2       # half the jobs
npm run sdk:check -- --list            # the jobs; add --shard to list one shard
```

- **The partition** is a pure function of the job names and `scripts/sdk-weights.json`: weighted jobs heaviest first, each into the shard with the least weight so far; a job without a weight goes to `hash(name) mod n`, so a new job moves no other. Every shard computes the whole partition, checks that it covers each job once, and prints `shard i/n: K of N jobs, partition <sha256>`; the shards of one run print the same fingerprint. Add a slow job to `sdk-weights.json` (whole seconds, 1 or more).
- **Memory.** Each job reserves 512 MiB when its recorded peak is under 400 MB and its file names no emulator, else 1 GiB. `MODWERK_SDK_JOBS` caps the jobs at a time. Under `"sessions": "shared"` a value that is no whole number of 1 or more is refused; under `slots` it is ignored.
- **The times file** `node_modules/.cache/sdk-check-times.json` is merged, never replaced, and only orders jobs inside a shard; it never moves a job to another shard.
- **Host test cap.** A module's host test over 10 s of CPU here (30 s on CI) is reported on a `Module host tests:` line, and fails only under `"hostTestCap": "fail"`.
- **Own builder.** `MODWERK_SKIP_OWN_BUILDER=1` leaves the own-builder tests out of the run but not out of the partition.

On pull requests the planner's `sdk` field (`reachesSdkSuite` in `scripts/change-scope.mjs`) selects the whole suite in two shards. On main, Pages always runs all SDK jobs in three parallel shards after approval. Deployment waits for the frontend and all three shards to pass.

### ColdFire cases

Tests that build ColdFire code skip themselves when `m68k-elf-gcc` is not on `PATH`, which is how a computer without the toolchain runs them. The CI job `coldfire-cases` runs them for real: `scripts/test-coldfire-cases.sh <image id>` in the pinned toolchain image, with no network and the source mounted read-only, with and without the tools. It runs every suite file that names `m68k-elf`, not only the listed ones.

`scripts/coldfire-cases.json` lists the cases that skip without the toolchain and must pass with it, as `<suite file>::<unittest id>`, one per line, sorted. The job fails when:

- a listed case fails, is skipped or did not run (renamed or removed, or its file, class or module did not load);
- a case, subtest or fixture that is not listed fails only with the toolchain;
- a test file exits red only with the toolchain and no case says why: it crashed outside unittest's records;
- a case passes only with the toolchain and is not listed (`... runs only with the ColdFire toolchain and is not listed: add it to scripts/coldfire-cases.json`), so a case taken out of the list is seen.

`module-pr-ok` needs this job wherever the SDK suite runs, so it blocks merges. To update the list, run `sdk:check` once with `m68k-elf-gcc` 16 on `PATH` and once without, with no firmware variables set, and list the cases that skip without and pass with. On a computer without the toolchain the check prints `Not run here, runs in CI job coldfire-cases: ...`. The list is not a verdict file; adding it to `VERDICT_FILES` is the owner's choice.

## Record

`npm run check -- --base origin/main --record <step>` writes the step's row in `scripts/check-measured.json` with its figures: `ci` and `local` seconds, `cpu` and `mb`, one step per line, sorted. Use it for a new step and after a change that moves a step's cost.

- Recording `test` runs that step's Vitest at 2 workers (`MODWERK_TEST_WORKERS=2`) and recording `sdk:check` runs that step's SDK suite at 2 jobs (`MODWERK_SDK_JOBS=2`), so its figure does not depend on how many cores the computer has. Other steps, and the rest of the run, are not pinned.
- It samples memory with `ps` while the step runs: the larger of the whole process tree and the largest single process's peak.
- It prints `Recorded <step> in scripts/check-measured.json...`. If the step did not run and pass in this check it says `--record <step>: the step did not run and pass in this check, so nothing was recorded...`.
- Record on the computer you want the figure for. Run nothing else at the same time.
- `mb` is held below what a step declares (`memoryMb` in `scripts/checks.mjs`, test `declares memory for every step`). On the 16 GB 8-core Mac a cold `lint` peaked at 2,065 MB, `typecheck` at 2,005 MB, `machines:check` at 84 MB and `machines:generate` at 83 MB, above what is declared less 25 %, so those four rows keep an older `mb` until their `memoryMb` is raised; a lease priced from them under `shared` is short by about 20 % for `lint`.

## Several sessions

Heavy checks from several sessions on one computer take turns rather than each taking all of its memory.

```bash
npm run slots
```

prints the slots, the mode, the leases and the queue. In the shipped `"sessions": "slots"` mode there is one slot per 6 GB of memory and per 4 cores, at least one: a 16 GB 8-core Mac has 2. `MODWERK_SLOTS` overrides the count (`0` turns the queue off); CI never waits. A check prints `waiting for a free slot (...)` and then `got a slot after Ns in the queue.`

Under `"sessions": "shared"` a check leases the memory its steps declare (`memoryMb` in the table) and starts when it fits beside the leases that live, keeping a reserve of the larger of 1 GiB and an eighth of the memory. It prints `waiting to run beside N other check(s)...`, `admitted after Ns in the queue.` and `Memory: leased N MB (...)`.

- A check that cannot be sized runs only when no lease lives and no older waiter is queued; an older waiter has priority after ten minutes.
- Markers in `slot-0` to `slot-N` (at least eight) keep older checkouts and slot-mode runs out while a lease lives. `admit.lock` serialises admission and is broken when its owner is dead or it is older than 30 s.
- An unreadable live lease counts as the whole computer; `npm run slots` shows it with its file.
- Under `shared`, `MODWERK_TEST_WORKERS` is passed on as given. Under a lease, `sdk:check` is priced at 1 GiB a job.
- `MODWERK_SLOTS` forces slot mode whatever the policy says, except in CI: a CI run takes no slot and no lease, each runner being a computer of its own.

Known limits: a stale lock can be broken by two sessions at once; a reused process id keeps a dead lease alive; a killed marker's process id lets a slot-mode run slip in for up to three seconds.

## Test selection shadow

The planner runs a whole suite for most changes; a selection would run less. `"selectionShadow": "report"` computes three selections beside every run that has a base and changes nothing: the full run is still the verdict.

| Selection | Rule |
| --- | --- |
| D2 (Vitest) | A module-only change runs the Vitest files that read the library, import a file that does, name a gate script or an npm script that runs one, name the changed module's id or folder or a changed path, or are gate tests. |
| D3 (SDK jobs) | A module-only change runs every SDK job `scripts/sdk-reach.json` does not declare as not reading the library, and the changed module's own host tests; another module's host test is skipped unless it names a changed folder or a catalogue file. |
| D9 (packages) | A release that deletes only its own previous package counts as a module change, not a full run. |

A selection applies only to a change confined to modules. Otherwise the summary says why (`D2 does not apply (<path> is no module path and no release note)`): a path that plans a full check, a path no module owns that the Vitest files or the SDK suite may read, a deleted file, and for D2 code in a module folder.

The saving is far smaller than the design promised: a module-only change still runs most Vitest files and most SDK jobs, because most of them read the library. Selection stays in the code, off. The shadow exists to find out whether a selection is safe; nothing ships it.

It prints one summary line, `selection shadow (report only; the full run is the verdict): D2 would run N of M Vitest files, D3 would run N of M SDK jobs, ...; none of the skipped failed.`, and when a selection would have skipped something that failed in the full run, one line each: `selection shadow: D2|D3|D9 would have missed <file> (failed here[, passed alone])`. `sdk-reach: row <job> ignored: <why>` means a row of `scripts/sdk-reach.json` was not honoured: the job or a file it loads names the library or a gate, loads code by a computed name, or starts a process and its reason was not written by hand. Rows are re-checked on every run. `Headroom: selection-shadow scanned N files of 5000` is the scan's own budget.

It is not computed with no base, for a documentation-only plan, when a rerun carried steps, when the run was interrupted or the suites never started; `npm run build` never runs it. The record goes to the shadow file in `<git common dir>/modwerk-cache/` locally (`--report --local` below reads it); in CI it is a `::notice title=Selection shadow::` annotation and at most four warnings.

```bash
node scripts/test-selection.mjs --base origin/main --list
node scripts/test-selection.mjs --report --since 2026-12-01 --local
node scripts/test-selection.mjs --report --since 2026-12-01
```

`--list` shows what each selection would run for your change. `--report` counts, per rule, on how many pull requests it applied and how often it would have missed; without `--local` it reads the CI annotations through `gh`. The step is the row `selection-shadow` (class `report`: a report step is never failed). Before a selection runs for real, the report must show weeks without one `would have missed` line, and the owner must decide that main alone catches what a selection skips.

The changed set decides both the scope and the selections: `node scripts/changed-modules.mjs --base <commit> --json` prints `{all, reason, modules, inert, behind}`. `all` is true when it cannot name the changed modules: no base, an empty diff, a path the planner runs every check for, a deleted file no module owns, or a path no module or listed aggregate owns that the gates read. Any documentation path outside a module folder (every `.md`, the images under `docs/`) is such a path and answers `all` too. `inert` lists the changed paths that belong to no module and no gate.
