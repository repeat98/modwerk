# Publishing updates as a module author

A device reviewer or repository maintainer can review and merge a module's first release and register the submitting modder ([first releases](DEVELOPER_WORKFLOW.md#who-reviews-a-first-release)). After that, its registered author can request automatic merge and publication of their own updates. Open a pull request against `repeat98/modwerk` `main`; pushing to a personal upstream repository does not submit an update to Modwerk. Ownership changes, shared SDK/compiler changes and release exceptions still need owner review.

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

Pushing Git commits does **not** increment a module version. Your agent changes the semantic version explicitly: a compatible bug fix normally increments the patch number (for example `0.1.0-experimental` to `0.1.1-experimental`). Keep the exact version in its manifest, catalog and release notes synchronized. Pushing to a fork or another upstream alone does **not** update Modwerk's frontend.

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

## Prepare the release

1. Merge current `main` into your branch; never rebase, since catalogue rows pin the pull request's own commit ([Make it mergeable](DEVELOPER_WORKFLOW.md#make-it-mergeable)). Edit your module under `sdk/<machine>/modules/<id>/` and keep its original authors and licences. Include the fix's changelog update in your module’s `src/community/module-changelogs/<id>.json` in this PR. For automatic publication, increase its semantic version and update its catalog entry and matching changelog entry, including for documentation-only updates. Ordinary documentation/media-only fixes add a clearly marked note to the current version unless publishing a new version; see [release notes](ADD_A_MODULE.md#release-notes-required-for-every-fix-and-module-version). To rename a published module, change its name and keep its id: the folder, symbols, import records, packages and changelog file name stay as they are. The site ties followers, likes, download counts, Ko-fi links, saved backups and configuration links to the id, and a new id is announced as a new module; Improved SMPL is still `sample-rate` and FM Synth still `synth`.
2. Follow [the module workflow](ADD_A_MODULE.md) and [qualification requirements](MODULE_QUALIFICATION.md). Runtime changes need current source/build evidence and native/browser parity. Exercise multiple instances with different settings across tracks, FX slots and DSP cores where supported; check instance isolation, Part save/reload, project save/load/reload, and a restart retaining only battery RAM and the saved card. Record physical reboot reports separately from emulator evidence. An explicit project load after fresh boot does not prove reboot survival. Failed or untested required acceptance checks need owner review and cannot use automatic publication. Editorial updates may retain approved evidence through the existing checked path.
3. Regenerate the catalog, rebuild changed Octatrack packages with the reviewed isolated toolchain, and commit the source, documentation, evidence, media and packages together. For Digitakt/Digitone runtime updates, include each approved OS variant of your own `vendor/elekloader/catalog/*.modwerk`, and update its pins in your module's own record, `sdk/imports/elekloader-<id>-<date>.json`, to the new version. The lock and other modules' records stay unchanged. Pin each package to the exact module source commit in the already approved GitHub repository (no floating release tag), retain its stock target, author and licence, and verify source/native/browser parity for that released package. Kit code, cores, dependencies and other modules stay fixed. Source or version changes without matching shipped packages cannot publish automatically. Keep firmware, projects/cards and raw dumps local. Run `npm run pr:ready -- --author <your-login>` until it says Ready: it brings in current `main`, regenerates the catalog, runs the checks CI runs and says whether the bot can merge your update ([Make it mergeable](DEVELOPER_WORKFLOW.md#make-it-mergeable)). Keep the PR to your module: a guide edit or a finding for other developers goes in its own docs-only PR ([Share what you learn](DEVELOPER_WORKFLOW.md#share-what-you-learn)), because anything outside your module's folder ends automatic publication.
4. Open your PR and check both boxes below only after personally reviewing the actual evidence. You may check them after CI passes: editing an open PR invokes the trusted release verifier against the current source checks, without rebuilding. Editing a closed PR does not rerun source CI or request another release:

   - [ ] Automatically merge and publish my module update after checks pass.
   - [ ] I verified the source, licences, UI and qualification reports, including instance isolation and Part/project/reboot persistence where applicable; no required acceptance check is failed or untested.

The workflow verifies your numeric GitHub account ID against `.github/module-authors.json` on the original base commit, then checks authorship or maintainership in the original published manifest. It grants no repository-wide write permission or site administration. A PR cannot change its own ownership, licence metadata or licence text, effect ID, the author registry, common build/runtime code, workflows, other modules or their compiled packages. New import records can describe only the author's modules; published release notes stay intact. Octatrack generated packages must reproduce the fixed compiler's output in CI. Digitakt/Digitone source is compiled twice in isolation; their separately shipped `.modwerk` packages retain their approved stock targets and must pass catalog/hash validation and the author's actual parity/qualification verification. Changes outside that scope remain ordinary PRs for owner review. Until #1023 lands, a Mute Modes source change also changes its table-owner declaration (`sdk/machines/octatrack/module-adapters/table-owners/`, `candidate-recipes.json`) and therefore the beta base, so every Mute Modes update is owner-reviewed. Before publishing the module, ship a base that admits both the live and incoming packages. Keep each approved package, declaration, recipe and the source files named in it together under its version in `module-adapters/table-owners/`.

`Module PR checks` must succeed on this exact head and base. A trusted CI job name records both hashes, so fork PRs work even when GitHub omits their workflow-run PR association. Required compilation jobs cannot be skipped. A new push, rerun or change to main invalidates the earlier check; merge current `main` and rerun it. GitHub's branch protections remain enforced by the merge API. The automation does not bypass reviews required by a repository ruleset.

The privileged `Publish module author updates` workflow handles successful source CI and edits to open PRs, and checks out only trusted `main` for either event. It reads the PR as Git objects and GitHub metadata. It installs no PR dependencies, executes no PR code, restores no PR cache and consumes no build artifact. The merge is made by `github-actions[bot]` with the expected head SHA, and its two parents must match the checked base and head. If main changes during the merge, publication stops, the bot tells the owner on the PR, and owner review is required.

The publisher independently checks the bot's merge event, both merge parents, the original ownership/registry, current successful CI and exact change scope. Merely merging with another account or inserting approval in a package is insufficient. Compilation, version, licence, documentation, qualification and package reproduction gates remain in place. A failed release keeps the previous published release available.

Three safeguards cover a stolen account or a bad update, because an automatic release reaches instruments without the owner reading it first:

- **New addresses go to owner review.** If your update's source names a 32-bit address (`0x` and eight hex digits) that the published version's source never named, such as a new hook, stock routine, register or flash location, the bot does not merge it and says why on the PR. Bug fixes and tuning inside the code you already have stay automatic; about one in four past updates added hooks and would have waited for the owner. It is a tripwire, not a sandbox: an address computed at run time passes it.
- **The owner is told about every automatic release.** After the merge the bot comments on the PR, mentioning the owner, with a link to the exact changes.
- **Followers hear about it 48 hours after it goes live.** The site marks the release, and the community API stores a hold the first time it sees it; the hourly check queues the follower updates once the hold ends, and the daily digest timing still applies. A newer version published during the hold replaces the held one, so followers are only told about the replacement. `/modwerk resolve` works during the hold and reports no queued updates yet.

Keep two-factor authentication on your GitHub account while you are in `.github/module-authors.json`. GitHub cannot show the owner whether it is on, so this is a condition of registration rather than a check.

Because `GITHUB_TOKEN` merges do not trigger push workflows, the author workflow explicitly dispatches both site and community API publication. Dispatch failure is visible in the author workflow; rerun the site's and Worker's normal workflows on main to retry publication. Successful merge alone is not confirmation that deployment finished.

## Repository setup

This implementation needs no new personal access token, repository-wide collaborator invitation or secret. Keep `MODULE_APPROVER_GITHUB_ID` configured for ordinary owner-reviewed releases. The author workflow uses its job-scoped `GITHUB_TOKEN` with contents, pull requests and Actions write permissions. Enable repository Actions permissions if organization policy disables them; forks may still need GitHub's first-contributor workflow approval.

If main requires an approving review for every PR, GitHub will block automatic author merges until that rule is adjusted. Keep required `module-contract` and relevant source-build checks and require branches to be up to date; do not give the bot a general bypass of branch protections. The scope policy supplies owner review for changes beyond authors' own modules. Review repository-wide consequences before changing a ruleset.

All current published primary authors are registered with numeric IDs from their public GitHub repository owner records. On the first reviewed addition by a new author, register that account ID in the same PR. Release authority grows slowly and stays narrow: a registered author can release only their own modules, and nobody gains wider rights for being the most eager helper. Handle renames, maintainer appointments and revocations also need owner review of the registry/manifests. Website module claims and developer sign-in do not change this release authority.

## Recover an unpublished update

To undo an unpublished Modwerk update, restore the module folder, module changelog and package pins from the last successful production release. The version check compares the files with that release and checks the package pins against both that commit’s catalog and the live catalog, including when the published download has a different version from the module page. This check needs network access and the release commit in the local Git history.
