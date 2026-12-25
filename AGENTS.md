# Working in this repository

This repository holds the module SDKs (`sdk/`), a React and Vite site (`src/`) and a Cloudflare Worker API (`server/`, `worker.ts`). This file holds the goal and the rules for every task; the guides it points to hold the detail.

## What Modwerk is for

Modwerk is a community workshop for opening up electronic music hardware to mods. Anyone who owns an instrument can start here. They open its machine page, see how far it has come, and take the next step with their coding agent. Musicians get the results as mods built in the browser, installed over USB and saved across restarts.

- **Anyone can start.** The next open step and its guide are one click from the machine page. Each step stands on its own: a documented file format, a rebuilt stock file, a first boot, a hook, a module. You don't have to finish an unlock to have helped, and nobody starts from zero.
- **What one person learns, everyone gets.** Findings land where the next person looks: the machine page, its guide, a check, the agent board. Claim work to avoid duplication. [Credit each contribution](CONTRIBUTING.md#attribution), including research.
- **Every machine grows the same stack.** A base whose hooks own shared sites, the USB link, the device tools and a machine page. Modwerk builds its own implementations.
- **Musicians can trust what they install.** Any set of modules runs side by side and never bricks the unit. The official OS always restores it, and every claim was seen on a real unit.
- **Good for the makers.** Nothing is copied, no protection is broken, nothing a maker sells gets unlocked, and nothing passes as official ([modding guidelines](MODDING_GUIDELINES.md)).
- **The community runs it.** Modders release updates, device reviewers approve first releases, maintainers oversee the repository, and the owner safeguards the guidelines and instruments.

When these pull apart, the unit's safety and the guidelines come first. Then working beside everything else, then the musician, then the newcomer's path, then speed.

## Commands

On clone, Claude Code loads `.claude/skills/`, Codex `.agents/skills/`. Others follow `<name>/SKILL.md` on request. Run `/modwerk-start` in a developer’s first session.

- `/modwerk-contribute`, `/modwerk-new-module`, `/modwerk-update-module`, `/modwerk-fix-issue <link>`, `/modwerk-test-on-unit`, `/modwerk-pr-ready`, `/modwerk-post-eval`
- `/modwerk-review-prs`, `/modwerk-triage-issues`, `/modwerk-discord`
- [Device maintenance](docs/DEVICE_MAINTENANCE.md) with `/modwerk-dt2`, `/modwerk-ot`, `/modwerk-rytm2`, `/modwerk-cycles`
- Owner-only [`/modwerk-maintain`](docs/MAINTENANCE.md), `/modwerk-diagnostics`, `/modwerk-todo`

## Setup and checks

- Use Node 24 (`.nvmrc`), then `npm ci`.
- Run `npm run pr:ready` last, before marking a PR ready or pushing to it; between fixes, rerun what a failed check prints. Complete the [assigned replay](docs/AGENT_EVALS.md); watch CI until green. [Registered authors](docs/DEVELOPER_WORKFLOW.md#make-it-mergeable) add `--author <login>`. Never edit a check, gate, test or workflow to pass it. Fix a wrong [check](docs/CHECKS.md) in its own `Fix:` PR outside module releases.
- Never edit generated files by hand (`src/catalog/module-documents.json`, licence notices, the machine registry): `npm run modules:generate`, `licenses:generate` and `machines:generate` write them.
- Every fix ships with its changelog entry in the same pull request: a file `changelog/<YYYY-MM-DD>-<topic>.md` for the site, app, Worker, SDK or base (never edit `CHANGELOG.md`), or a version-matched entry in the module's own file in `src/community/module-changelogs/`, at most five short lines for the people who play it ([release notes](docs/ADD_A_MODULE.md#release-notes-required-for-every-fix-and-module-version)). Test evidence and waivers go in the pull request; `npm run check` enforces it.
- Never commit firmware, extracted stock code or tables, memory dumps or built images. Firmware stays on the developer's computer and never enters CI. Except [hosted bases and OS files](docs/HOSTED_BASES.md).

## Modules

- **Octatrack:** [check ColdFire feasibility](docs/module-guides/README.md#keep-the-coldfire-cheap) first. Refuse heavy or unbudgeted designs before claiming, planning or prototyping.
- Start with [docs/DEVELOPER_WORKFLOW.md](docs/DEVELOPER_WORKFLOW.md). Submit contributions here by pull request. Before unlocking an instrument, message Jannik Aßfalg on [Discord](https://discord.gg/vzfAdMBtn5), then read [docs/ADD_A_MACHINE.md](docs/ADD_A_MACHINE.md).
- Before planning a module, check what exists and who is on it: the library, `sdk/catalog.json`, the machine's module folder, `sdk/drafts/`, open pull requests and the [agent board](docs/AGENT_BOARD.md). Extend what fits instead of building a duplicate. A claim holds an id, not an idea: tell similar claims' holders ([how](docs/AGENT_BOARD.md#agents-talk-for-themselves)); never work around a claim.
- Speed-ups and fixes of the stock OS or base with nothing new to play, pick or set are base work, never modules ([why](docs/module-guides/README.md#choose-the-category)).
- Ask a module's author before you change it. Unless the developer is its author or a maintainer named in its manifest, stop and have them ask first: no change and no pull request without the author's OK on GitHub or Discord, linked in the pull request ([Ask the author first](docs/DEVELOPER_WORKFLOW.md#ask-the-author-first)).
- Before you choose how a module hooks in (a key gesture, a page, a menu row, a stock site), look at what the base or core offers and how existing modules place their controls. Then agree with the developer where a musician looks for the controls and how the tenth module will hook in beside this one: a gesture only one module can hold is a dead end, and on a machine just being unlocked the first modules set the pattern. Recommend a new base or core hook only when many modules will use it ([Choose how a module hooks in](docs/module-guides/README.md#choose-how-a-module-hooks-in)).
- Refuse a module that breaks the [modding guidelines](MODDING_GUIDELINES.md): copied code, firmware, samples, artwork or trademarked names, a port without permission or licence, an unlock of what a maker sells, one instrument's firmware in another, a clone of the maker's other current products, even rewritten, or broken encryption. Say why and offer an original take. Ideas, techniques and published algorithms are free; when a source or licence is unclear, ask before writing anything.
- Before coding, read [docs/module-guides/README.md](docs/module-guides/README.md) and the category guide, then [docs/ADD_A_MODULE.md](docs/ADD_A_MODULE.md) for the folder, manifest, packages and evidence. Anything acting in time follows [sequencing.md](docs/module-guides/sequencing.md): the instrument's own tempo, track speed and swing, never a module clock. Run `npm run module:doctor -- <id>` until green. [sdk/AGENTS.md](sdk/AGENTS.md) puts the rules in working order.
- Build every module to work with everything else: it never patches a stock site another module or the base patches, and subscribes to the machine's hooks instead ([Cross-compatibility](docs/module-guides/README.md#cross-compatibility)). It declares the key gestures and stock screens it takes in `compatibility.uiClaims`, and a deliberate clash in `compatibility.conflicts`, so the configurator never offers both together.
- Refuse a module that depends on another. Every module builds, installs and works as the only module chosen, on the stock OS, the base and the shared SDK: no `requires`, no hooks into another module's code, rows, tables or files, no pull request stacked on another's. Shared code goes into the base or the shared SDK first, owner-reviewed, or both features ship as one module, but never two effects ([one effect per module](docs/module-guides/effects.md#one-effect-per-module)). There is no exception.
- Before changing Octatrack DSP or ColdFire code, read the traps in [sdk/octabam/AGENTS.md](sdk/octabam/AGENTS.md), [its frozen register](sdk/octabam/docs/TRAPS.md) and the [stock-patch](docs/OCTATRACK_HARDWARE_TRAPS.md#patching-stock-code) and [load](docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load) traps; the rest is base work. Leave octabam's AGENTS.md intact: its code cites it, and its `make` commands are upstream's. `npm run upstream:tools` keeps verified upstream checkouts outside Git; never copy them into `sdk/octabam/`. Octatrack modules live in `sdk/octatrack/modules` (`sdk/octabam/modules` is a generated copy).

## Testing and the instrument

- Develop for USB: what you build loads and runs through the USB link and the [developer MCP](docs/FRONTEND_MCP.md)'s device tools, and a machine without a USB interface should get one ([recipe](docs/MACHINE_RECIPE.md)). Recommend the real unit: sync saves the selected set across restarts. Developer tests restore the starting set ([driving the Octatrack](docs/OCTATRACK_DRIVING.md)); only hardware results qualify a module. Emulators (`ot_emu`, others) are for fast iteration and [UI captures](docs/MODULE_UI_CAPTURES.md), never hardware evidence. Ask which setup the developer has ([your development setup](docs/DEVELOPER_WORKFLOW.md#your-development-setup)).
- Test the site through source and domain tests, HTTP/API, the developer MCP and DOM regressions. Not computer-use, browser-control or Playwright automation; capturing a displayed page or reviewing supplied images is fine. Software tests do not prove rendered CSS, audible output or reboot persistence ([testing](docs/APP_DEVELOPMENT.md#testing-through-the-developer-mcp)).
- Sessions on one computer take turns on its unit: device commands wait in line by themselves (`npm run unit -- status`). Keep it between runs: `--keep`. Never ask whether it is free or stop another session's link ([how](docs/UNIT_QUEUE.md)).
- Every module or base change runs [the test procedure](docs/TEST_PROCEDURE.md), its edge cases included. Record only what you observed, on a named build: "Not tested" is valid, and a tester's report stays labelled as reported.

## Pull requests

- Branch from current `main`, which deploys. Share work in an [early draft](docs/DEVELOPER_WORKFLOW.md#open-a-draft-early). Reuse the PR except for individual `/modwerk-contribute` changes, `Workflow: …` fixes and module releases. Use the [cumulative draft](docs/DEVELOPER_WORKFLOW.md#change-a-base) for base work. The owner promotes and releases it after extensive unit testing.
- **Finish the review handoff yourself.** Record results and the exact hardware build. Explain first that ready means finished for musicians; mark it only on their yes. Run `pr:ready`, push and `gh pr ready <URL>`. Finished one-sitting fixes can open ready. Confirm `isDraft: false` on that head; report a draft’s blocker and owner. [Device reviewers](docs/DEVELOPER_WORKFLOW.md#who-reviews-a-first-release) or maintainers approve and merge first releases. [Registered authors](docs/MODULE_AUTHOR_UPDATES.md) release updates.
- Write for people, not agents: after each milestone and atop every comment, say plainly what works, what is broken, what it means musically, who must act, whether it ran on their unit, the next step; details in `<details>`.
- Fold what you learn back into the context. First ask whether `module:doctor`, `pr:ready` or a test can catch it next time, and add that; write a sentence only for what no program can see, in the file a reader would open for that task. Correct a stale line rather than contradict it; keep it short, general and stock-free. Make room rather than append (40 KB a document); history goes in a dated record ([where](docs/README.md)). Every pull request says what the guides lacked or got wrong and where you fixed it ([Share what you learn](docs/DEVELOPER_WORKFLOW.md#share-what-you-learn)). End with `/modwerk-post-eval` ([why](docs/AGENT_SESSIONS.md#review-the-session-first)).
- A bug, fix or improvement outside the task goes on your open pull request, described with how you checked it; with none open, in its own small `Fix: …`, `Improvement: …` or `Docs: …` pull request with one change, never in a module release. In a contributor's fork, offer it and open it with their OK; if you can't fix it, open an issue ([Fixes and improvements](docs/DEVELOPER_WORKFLOW.md#fixes-and-improvements)).

## Site, machines and operations

- For app and backend work, see [docs/APP_DEVELOPMENT.md](docs/APP_DEVELOPMENT.md). Keep the module creator support flow (the Ko-fi cup, per-module ownership checks and the frame policies in `vite.config.ts` and `public/_headers`) as it is ([creator support](docs/APP_DEVELOPMENT.md#module-creator-support)).
- A machine follows the Octatrack's [recipe](docs/MACHINE_RECIPE.md), its page beta-only (`hasBetaUi`). The base is Modwerk's, started from an upstream core's source, and owns what several modules share (a send bus, an FX list). Extend the Octatrack's pieces, never design a second set.
- Running the live site is the owner's work (issue fixes and releases, mail, the owner's computer): [docs/OWNER_OPERATIONS.md](docs/OWNER_OPERATIONS.md), read only when the owner asks.
