# Publishing updates as a module author

A device reviewer or repository maintainer can review and merge a module's first release and register the submitting modder ([first releases](DEVELOPER_WORKFLOW.md#who-reviews-a-first-release)). After that, its registered author can request automatic merge and publication of their own updates. Open a pull request against `repeat98/modwerk` `main`; pushing to a personal upstream repository does not submit an update to Modwerk. Ownership changes, shared SDK/compiler changes and release exceptions still need owner review, unless the owner made you a [trusted author](#trusted-authors).

Automatic publication covers code and package releases for the Octatrack, the Digitakt and the Digitone. On the other machines, such as the Digitakt II and the Analog Rytm, the bot merges only documentation and manifest updates: for a release that changes the module's code or package, run `npm run pr:ready` without `--author`, and a [maintainer](DEVELOPER_WORKFLOW.md#who-reviews-a-first-release) merges it. `pr:ready -- --author` says so within seconds, before its full check.

## Merge a first release

Use `/modwerk-review-prs <number>` and the [review checklist](MAINTENANCE.md#pull-request-worker). When the reviewer chooses merge, submit an approving GitHub review for the exact commit inspected. Post a new PR comment containing `/modwerk merge <full-reviewed-head-sha>` from the same account. The **Merge a reviewed submission** workflow in GitHub Actions verifies the live review, scope and CI. If GitHub holds the first contributor's CI, the command starts only the reviewed Module PR checks. Wait for green and post the same command again. The maintenance worker records the reviewer and merges that commit. If the PR changes, review its new head. If main advances, merge main into the PR and rerun checks. For your own first release, ask another assigned reviewer or a maintainer.

## Start with an issue

For a report that needs a reply rather than code, stay on GitHub. No fork, coding agent, repository write access or owner review is needed. Post one new comment:

| Situation | Command |
| --- | --- |
| Need reproduction details | `/modwerk needs-info <question>` |
| Reproduced a bug | `/modwerk confirm <affected-version|unknown> <evidence>` |
| Waiting for a candidate fix to be tested | `/modwerk awaiting-verification <explanation>` |
| Reporter never supplied enough information | `/modwerk close insufficient_information <explanation>` |
| Usage question or requested enhancement | `/modwerk classify question|feature <explanation>` |
| Need the command list | `/modwerk help` |

Registered authors can act immediately. Other declared maintainers verify GitHub and claim their module once in Creator settings, then can triage, close and reopen its reports. They do not gain release-author or repository-wide privileges. A known bug remains confirmed while waiting for more information. Whole-configuration confirmations use `unknown` and do not blame every included module. Further actions are in [Manage reports](DEVELOPER_WORKFLOW.md#manage-reports-on-github).

In your fork, tell your coding agent:

```text
Fix issue https://github.com/repeat98/modwerk/issues/<number>
```

`AGENTS.md` tells it to read the issue, prepare the fix, update the version and changelog, and guide the hardware checks for your exact build. Every fix includes an entry in your module’s `src/community/module-changelogs/<id>.json` in the same PR, matching the released version and telling players in at most five short lines what changed for them ([release notes](ADD_A_MODULE.md#release-notes-required-for-every-fix-and-module-version)). Preserve previous entries; never claim unobserved hardware results. GitHub report links can be copied directly; private report pages also offer **Copy fix prompt**. Replying and triaging need no fork or coding agent. The agent must ask for actual hardware results when they are missing; it cannot perform those tests or invent a pass. Tell it what happened, including failures, and it can continue preparing the release when all required results pass. The two PR checkboxes require your own evidence verification.

Pushing Git commits does **not** increment a module version. Your agent changes the semantic version explicitly: a compatible bug fix normally increments the patch number (for example `0.1.0-experimental` to `0.1.1-experimental`). A change that would make saved projects play differently (a control removed, renamed, moved or given other values, or a clearly different sound) is not an update: it ships as a new module ([updates keep saved work](#updates-keep-saved-work)). Keep the exact version in its manifest, catalog and release notes synchronized. Pushing to a fork or another upstream alone does **not** update Modwerk's frontend.

| Step | What is ready | Issue status |
| --- | --- | --- |
| Fix and private tests | Local build; website still serves the current release | Open |
| Push and open opted-in PR | New code and version await checks | Open |
| Checks pass and author workflow merges | Publication starts | Open |
| Site deployment succeeds | New frontend/catalog available; verify the version and a saved compatible firmware download | Open until verified |
| Live version and download verified | Fix released; link the version and module/release | Resolve the issue |

Follow **Module PR checks**, then **Publish module author updates**, then the site's deployment and community Worker workflows in GitHub Actions. A green PR or merged badge alone does not establish a live frontend. If any required stage fails, keep the issue open and the previous published release available. Use `Related to #<number>` in the PR instead of merge-time closing keywords.

After verifying the exact published download on the unit, finish the release by posting this new comment on the GitHub report:

```text
/modwerk resolve <published-version> verified-download
```

The comment is the author's actual version-bound download confirmation. A coding agent can post it only after the author supplies those results; it cannot invent a pass. The signed webhook verifies the numeric GitHub account against `.github/module-authors.json`, current catalog maintainership, suspension, revocation and existing reporter sharing. No website claim or repository-wide GitHub write access is required. The shared release gate checks the exact live version, posts the public release link, closes the issue and synchronizes Modwerk and reporter status notifications. Published module versions automatically notify their followers, including eligible prior downloaders. Update email is enabled by default and uses the existing daily module digest; members can unfollow a module or opt out of update/activity email. No per-release announcement opt-in is required, and legacy `announce` flags do not suppress notifications. Equal-version media or documentation edits do not replay an update, and superseded inventories never announce an older release. Before pushing a module update, the coding agent must tell the maintainer in chat that successful publication will notify followers, including by email according to their preferences; a push alone does not send mail. Missing live publication, withdrawn sharing or failed GitHub closure keeps the report open. Durable command receipts and notification keys keep redelivery quiet.

Usage/configuration questions, duplicates, unconfirmed reproduction, insufficient information and withdrawn reports can use `/modwerk close configuration|duplicate|not_reproducible|insufficient_information|withdrawn <public explanation>` without claiming a firmware fix. `/modwerk reopen <public explanation>` reopens the report. Commands apply only to mapped public Modwerk reports for the author's or verified maintainer's module, or to a whole-configuration report that lists it (labelled `configuration`, with every module named). On those, `resolve` also names the module: `/modwerk resolve <module-id> <published-version> verified-download`, from that module's registered release author; edited comments and PRs cannot execute them. Direct GitHub issues without a Modwerk report still require authorized native GitHub closure.

The existing authenticated `POST /api/developer/modules/<community-id>/releases/complete` route remains for compatible clients. It accepts `{ "version": "<published-version>", "issues": ["<shared-report-id>"], "verifiedDownload": true }`, with at most 25 reports from the same currently claimed module. Creator settings retain Ko-fi/claim management and consent-controlled private details, with no duplicated public developer inbox.

Existing followers and eligible prior downloaders receive the normal per-version updates unless they opted out. Completion returns the actual stored notification count for this module/version. Push starts through the existing request/cron dispatcher. Email uses the existing digest schedule, settling delay and provider quota, including muted topics and opted-out mail. The hourly inventory sync remains a retry fallback. Do not create a second scheduler or blast, override preferences, or claim all recipients received a message from a queued count. Report the queue count and any actual delivery delay or failure.

## Updates keep saved work

A module id has one live version. The next build or sync gives every player the latest version, and their saved projects, Parts and sets then run on it; a saved set records the version it was made with but never holds it back. So an update must leave what players made sounding and working as it did.

**Fine in an update:**

- Bug fixes, including ones that change the sound to what the module was meant to do (clipping, aliasing, a dead knob). The release notes name each one.
- Lower CPU or memory use with the same sound.
- New controls after the existing ones, and new modes, pages or options that change nothing until a player picks them.
- A new default for fresh instances, and clearer descriptions.

**Breaking, so it ships as a new module:**

- Removing, renaming, moving or replacing a control, or changing what its existing values mean: its range (`count`), a value's label, its scale or curve.
- A clearly different sound at the same settings: another algorithm, voicing, filter, saturation or gain staging.
- Changing what the module's saved data means.

Ask yourself: would someone who loads a project they saved last month hear a difference they did not choose, or have to set something again? Then it is breaking. Reading old values and mapping them so old projects play the same keeps it an update; say how in TESTING.md.

**Ship a breaking change as a new module** with its own id and name, through a first release ([ADD_A_MODULE.md](ADD_A_MODULE.md)). The published module stays as it is and keeps getting fixes; its README and release notes point players to the new one. The new module starts without the old one's followers and downloads, which is the price of not changing anyone's music under them. If the two cannot run side by side, the new one names the old in `compatibility.conflicts`. The owner decides if and when the old one retires. A module only days old, or a control that never worked, can be an exception: ask the owner in the pull request.

**What the gate checks.** Automatic publication of an author update compares the manifest's `controls` with the published version. On the Octatrack each control keeps its place in the list (projects store knob values by place), its name, `count` and `labels`; on other machines each named control stays, with the same `count` and `labels`. New labelled values after the old ones (a new mode) pass, since a saved value is an index into them. Anything else goes to owner review, a [trusted author](#trusted-authors)'s update too. No program hears the sound, so the release checkbox has you vouch that projects saved with the published version keep their controls and sound, apart from the fixes the release notes name.

## Prepare the release

1. Merge current `main` into your branch; never rebase, since catalogue rows pin the pull request's own commit ([Make it mergeable](DEVELOPER_WORKFLOW.md#make-it-mergeable)). Edit your module under `sdk/<machine>/modules/<id>/` and keep its original authors and licences. Include the fix's changelog update in your module’s `src/community/module-changelogs/<id>.json` in this PR. For automatic publication, increase its semantic version and update its catalog entry and matching changelog entry, including for documentation-only updates. Ordinary documentation/media-only fixes add a clearly marked note to the current version unless publishing a new version; see [release notes](ADD_A_MODULE.md#release-notes-required-for-every-fix-and-module-version). To rename a published module, change its name and keep its id: the folder, symbols, import records, packages and changelog file name stay as they are. The site ties followers, likes, download counts, Ko-fi links, saved backups and configuration links to the id, and a new id is announced as a new module; Improved SMPL is still `sample-rate` and FM Synth still `synth`.
2. Follow [the module workflow](ADD_A_MODULE.md) and [qualification requirements](MODULE_QUALIFICATION.md). Runtime changes need current source/build evidence and native/browser parity. Exercise multiple instances with different settings across tracks, FX slots and DSP cores where supported; check instance isolation, Part save/reload, project save/load/reload, and a restart retaining only battery RAM and the saved card. Record physical reboot reports separately from emulator evidence. An explicit project load after fresh boot does not prove reboot survival. Failed or untested required acceptance checks need owner review and cannot use automatic publication, except where a [trusted author](#trusted-authors) waives them in their own approval record. Editorial updates may retain approved evidence through the existing checked path.
3. Regenerate the catalog, rebuild changed Octatrack packages with the reviewed isolated toolchain, and commit the source, documentation, evidence, media and packages together. For Digitakt/Digitone runtime updates, include each approved OS variant of your own `vendor/elekloader/catalog/*.elemod`, and update its pins in your module's own record, `sdk/imports/elekloader-<id>-<date>.json`, to the new version. The lock and other modules' records stay unchanged. Pin each package to the exact module source commit in the already approved GitHub repository (no floating release tag), retain its stock target, author and licence, and verify source/native/browser parity for that released package. Kit code, cores, dependencies and other modules stay fixed. Source or version changes without matching shipped packages cannot publish automatically. Keep firmware, projects/cards and raw dumps local. Run `npm run pr:ready -- --author <your-login>` until it says Ready: it brings in current `main`, regenerates the catalog, runs the checks CI runs and says whether the bot can merge your update ([Make it mergeable](DEVELOPER_WORKFLOW.md#make-it-mergeable)). Keep the PR to your module: a guide edit or a finding for other developers goes in its own docs-only PR ([Share what you learn](DEVELOPER_WORKFLOW.md#share-what-you-learn)), because anything outside your module's folder ends automatic publication.
4. Open your PR and check both boxes below only after personally reviewing the actual evidence. You may check them after CI passes: editing an open PR invokes the trusted release verifier against the current source checks, without rebuilding. Editing a closed PR does not rerun source CI or request another release:

   - [ ] Automatically merge and publish my module update after checks pass.
   - [ ] I verified the source, licences, UI and qualification reports, including instance isolation and Part/project/reboot persistence where applicable; no required acceptance check is failed or untested; projects saved with the published version keep their controls and sound, apart from the fixes the release notes name.

The workflow verifies your numeric GitHub account ID against `.github/module-authors.json` on the original base commit, then checks authorship or maintainership in the original published manifest. It grants no repository-wide write permission or site administration. A PR cannot change its own ownership, licence metadata or licence text, effect ID, the author registry, common build/runtime code, workflows, other modules or their compiled packages. New import records can describe only the author's modules; published release notes stay intact. Octatrack generated packages must reproduce the fixed compiler's output in CI. Digitakt/Digitone source is compiled twice in isolation; their separately shipped `.elemod` packages retain their approved stock targets and must pass catalog/hash validation and the author's actual parity/qualification verification. Changes outside that scope remain ordinary PRs for owner review. Until #1023 lands, a Mute Modes source change also changes its table-owner declaration (`sdk/machines/octatrack/module-adapters/table-owners/`, `candidate-recipes.json`) and therefore the beta base, so every Mute Modes update is owner-reviewed. Before publishing the module, ship a base that admits both the live and incoming packages. Keep each approved package, declaration, recipe and the source files named in it together under its version in `module-adapters/table-owners/`.

`Module PR checks` must succeed on this exact head and base. A trusted CI job name records both hashes, so fork PRs work even when GitHub omits their workflow-run PR association. Required compilation jobs cannot be skipped. A new push, rerun or change to main invalidates the earlier check; merge current `main` and rerun it. GitHub's branch protections remain enforced by the merge API. The automation does not bypass reviews required by a repository ruleset.

The privileged `Publish module author updates` workflow handles successful source CI and edits to open PRs, and checks out only trusted `main` for either event. It reads the PR as Git objects and GitHub metadata. It installs no PR dependencies, executes no PR code, restores no PR cache and consumes no build artifact. The merge is made by `github-actions[bot]` with the expected head SHA, and its two parents must match the checked base and head. If main changes during the merge, publication stops, the bot tells the owner on the PR, and owner review is required.

The publisher independently checks the bot's merge event, both merge parents, the original ownership/registry, current successful CI and exact change scope. Merely merging with another account or inserting approval in a package is insufficient. Compilation, version, licence, documentation, qualification and package reproduction gates remain in place. A failed release keeps the previous published release available.

Four safeguards cover a stolen account or a bad update, because an automatic release reaches instruments without the owner reading it first:

- **New addresses go to owner review.** If your update's source names a 32-bit address (`0x` and eight hex digits) that the published version's source never named, such as a new hook, stock routine, register or flash location, the bot does not merge it and says why on the PR. Bug fixes and tuning inside the code you already have stay automatic; about one in four past updates added hooks and would have waited for the owner. It is a tripwire, not a sandbox: an address computed at run time passes it. A [trusted author](#trusted-authors) skips it.
- **Changed controls go to owner review.** If a control of the published version is removed, renamed or given another `count` or `labels` (beyond new labelled values after the old ones), or on the Octatrack moves in the list, the bot does not merge it and names the controls on the PR. Controls added after the existing ones, new defaults and descriptions stay automatic; about one in twenty updates since September changed a control. No check hears the sound, so the evidence box below includes it ([updates keep saved work](#updates-keep-saved-work)).
- **The owner is told about every automatic release.** After the merge the bot comments on the PR, mentioning the owner, with a link to the exact changes.
- **Followers hear about it 48 hours after it goes live.** The site marks the release, and the community API stores a hold the first time it sees it; the hourly check queues the follower updates once the hold ends, and the daily digest timing still applies. A newer version published during the hold replaces the held one, so followers are only told about the replacement. `/modwerk resolve` works during the hold and reports no queued updates yet.

Keep two-factor authentication on your GitHub account while you are in `.github/module-authors.json`. GitHub cannot show the owner whether it is on, so this is a condition of registration rather than a check.

Because `GITHUB_TOKEN` merges do not trigger push workflows, the author workflow explicitly dispatches both site and community API publication. Dispatch failure is visible in the author workflow; rerun the site's and Worker's normal workflows on main to retry publication. Successful merge alone is not confirmation that deployment finished.

## Trusted authors

The owner can trust a registered author to approve their own updates, as he would. He lists them by numeric GitHub id, with his statement, in `sdk/approvals/trusted-authors.json`; only he changes that file. For an Octatrack module whose manifest names them as author or maintainer, a trusted author writes the module's `sdk/approvals/<id>-build-approval.json` themselves, with their own login as `approvedBy`. Its rules are the owner's: it binds the exact version and native source, never claims verified hardware, and waives only what it lists (current-build hardware, worst-case cycles, complete memory bounds, release documentation, the medium-pattern `release-cost`, which in their hands excuses only the instance curve, never the cost at rest). The bot then merges it with the module's package: `public/octatrack-modules/<id>/`, and the module's own rows in `src/engine/assets/octatrack-module-packages.json` and `sdk/machines/octatrack/frame-costs.json`. A trusted author's update may also reach new addresses (a new hook or stock site) without the owner. Everything else in the scope above, the owner notice and the 48-hour follower hold still apply. To withdraw the trust, the owner removes the entry.

## Repository setup

This implementation needs no new personal access token, repository-wide collaborator invitation or secret. Keep `MODULE_APPROVER_GITHUB_ID` configured for ordinary owner-reviewed releases. The author workflow uses its job-scoped `GITHUB_TOKEN` with contents, pull requests and Actions write permissions. Enable repository Actions permissions if organization policy disables them; forks may still need GitHub's first-contributor workflow approval.

If main requires an approving review for every PR, GitHub will block automatic author merges until that rule is adjusted. Keep `module-pr-ok` (it judges the contract, suites and source builds) and `describe` required, and require branches to be up to date; do not give the bot a general bypass of branch protections. The scope policy supplies owner review for changes beyond authors' own modules. Review repository-wide consequences before changing a ruleset.

All current published primary authors are registered with numeric IDs from their public GitHub repository owner records. On the first reviewed addition by a new author, register that account ID in the same PR. Release authority grows slowly and stays narrow: a registered author can release only their own modules, and nobody gains wider rights for being the most eager helper. Handle renames, maintainer appointments and revocations also need owner review of the registry/manifests. Website module claims and developer sign-in do not change this release authority.

## Recover an unpublished update

To undo an unpublished Elemod update, restore the module folder, module changelog and package pins from the last successful production release. The version check compares the files with that release and checks the package pins against both that commit’s catalog and the live catalog, including when the published download has a different version from the module page. This check needs network access and the release commit in the local Git history.
