# Documentation

Every document in `docs/`, one line each. [AGENTS.md](../AGENTS.md) says which to read first for a task.

**Keep them short.** `AGENTS.md` and every document here may grow to 40 KB, and one already longer may shrink but not grow: `npm run check` refuses an edit that only adds to it. Make room by cutting what is stale or said elsewhere; Git keeps the history. A new document gets a line here (a test checks).

**History goes in dated records, not in a guide.**

| Record | Where a new one goes |
| --- | --- |
| A module's test results | the module's own `TESTING.md` |
| Any other verification: a base, kit, core or builder change | `docs/verification/<YYYY-MM-DD>-<topic>.md` |
| An owner decision | [decisions/](decisions/)`<YYYY-MM-DD>-<topic>.md` |
| A change to the site or the tools | [changelog/](../changelog/)`<YYYY-MM-DD>-<topic>.md` |

[VERIFICATION.md](VERIFICATION.md) and [DECISIONS.md](DECISIONS.md) hold the entries up to 25 October 2026, [CHANGELOG.md](../CHANGELOG.md) up to 22 October; none of them takes new ones.

## Start here

- [MODDING_GUIDELINES.md](../MODDING_GUIDELINES.md): what Modwerk mods may and may not do, toward makers and other people's work; also published at modwerk.app/#modding-guidelines.
- [DEVELOPER_WORKFLOW.md](DEVELOPER_WORKFLOW.md): the shared context for Start developing: setup, submissions, reports, a mergeable pull request.
- [ADD_A_MODULE.md](ADD_A_MODULE.md): add, port or update a module, per machine.
- [CHECKS.md](CHECKS.md): what `npm run check` runs for a change and what its lines mean, the CI jobs, the policy switches, how to add a check.
- [module-guides/](module-guides/README.md): how a module should behave, per category.
- [ADD_A_MACHINE.md](ADD_A_MACHINE.md): bring a machine up before it gets modules.
- [MACHINE_RECIPE.md](MACHINE_RECIPE.md): the Octatrack's stack (base, hooks, USB link, loader, MCP, page) every machine gets, and where each one stands.
- [MODULE_AUTHOR_UPDATES.md](MODULE_AUTHOR_UPDATES.md): registered authors publishing their own updates.
- [OWNER_OPERATIONS.md](OWNER_OPERATIONS.md): the owner's issue-fix and release flow, mail sendouts, locks and disk rules.
- [DEVICE_MAINTENANCE.md](DEVICE_MAINTENANCE.md) covers the four instrument commands, their plans and how to approve a batch.
- [MAINTENANCE.md](MAINTENANCE.md): the daily pass the owner starts with "maintain": pull request, issue, beta and upstream workers, one briefing.
- [MAINTENANCE_BOT.md](MAINTENANCE_BOT.md): the bot that reviews pull requests and issues every 30 minutes, acts within its policy, and reports on Telegram.
- [MODULE_ADDITION_WORKFLOW.md](MODULE_ADDITION_WORKFLOW.md): moved to ADD_A_MODULE.md.

## Module reference

- [SDK.md](SDK.md): machine profiles, module contract v3, evidence tiers and the shared commands.
- [OCTATRACK_API.md](OCTATRACK_API.md): what an Octatrack module builds against: entry points, hooks, state, what stays stable.
- [MODULE_REPOSITORIES.md](MODULE_REPOSITORIES.md): the module folder and its manifest fields.
- [TEST_PROCEDURE.md](TEST_PROCEDURE.md): the steps every module or base change is tested through, in order, and its own edge cases (`npm run test:procedure`).
- [MODULE_QUALIFICATION.md](MODULE_QUALIFICATION.md): qualification gates: cycles, memory, hardware, exceptions.
- [MODULE_PERFORMANCE.md](MODULE_PERFORMANCE.md): how to measure a module before it is listed: worst-case cycles, a benchmark against stock and a stress run.
- [MODULE_RESOURCE_GAUGES.md](MODULE_RESOURCE_GAUGES.md): the CPU, DSP and memory gauges a release needs.
- [MODULE_UI_CAPTURES.md](MODULE_UI_CAPTURES.md): screenshots and the capture tool.
- [MODULE_SLEEVES.md](MODULE_SLEEVES.md): the recipe for a library card's sleeve cover.
- [MODULE_AUDIO_PREVIEWS.md](MODULE_AUDIO_PREVIEWS.md): a module's audio clip.
- [ELEMOD_SOURCE_BUILDS.md](ELEMOD_SOURCE_BUILDS.md): Digitakt and Digitone source builds in the pinned toolchain.
- [BUILDER_MEMORY.md](BUILDER_MEMORY.md): Octatrack DRAM regions and patch contracts.
- [NATIVE_TEST_PERFORMANCE.md](NATIVE_TEST_PERFORMANCE.md): the native assembler cache.

## Octatrack

- [OCTATRACK_HARDWARE_TRAPS.md](OCTATRACK_HARDWARE_TRAPS.md): what fails on a real unit: the base, the USB link, RAM boot, the DSP loader.
- [OCTATRACK_LFO_PMTR_EXTENSION.md](OCTATRACK_LFO_PMTR_EXTENSION.md): base-owned audio LFO SETUP destinations past stock 0–29 (`ot_lfo_pmtr_dest`).
- [OCTATRACK_MIDI_CTRL_HOOKS.md](OCTATRACK_MIDI_CTRL_HOOKS.md): proposed hooks on a MIDI track's CTRL SETUP and knob send, for NRPN (design).
- [OCTATRACK_CARD_WRITES.md](OCTATRACK_CARD_WRITES.md): cold starts, card-write interrupts and every path that writes the card.
- [OCTATRACK_TWO_SLOT_BASE.md](OCTATRACK_TWO_SLOT_BASE.md): base updates a power cut can't brick: two slots, a boot stub, the update on the unit's screen.
- [OCTATRACK_DRIVING.md](OCTATRACK_DRIVING.md): working a unit over USB from an agent.
- [UNIT_QUEUE.md](UNIT_QUEUE.md): how sessions on one computer take turns on its unit (`npm run unit`): waiting, holding, keeping the turn between runs, priority.
- [FRONTEND_MCP.md](FRONTEND_MCP.md): the developer MCP for the site and a connected unit.
- [OCTATRACK_MODULE_EDGE_CASES.md](OCTATRACK_MODULE_EDGE_CASES.md): what can go wrong across projects, Parts and power cycles.
- [OCTATRACK_MORE_EFFECT_IDS.md](OCTATRACK_MORE_EFFECT_IDS.md): more than 32 effect ids.
- [OCTATRACK_PACKAGE_DSP_HOOKS.md](OCTATRACK_PACKAGE_DSP_HOOKS.md): design: stock-DSP hooks and DSP memory claims that packages carry.
- [OCTATRACK_USB_AUDIO_MODULE.md](OCTATRACK_USB_AUDIO_MODULE.md): design: USB Audio as a module package instead of a base variant per layout.
- [OCTATRACK_RECONSTRUCTION.md](OCTATRACK_RECONSTRUCTION.md): source-bound USB packaging and explicit USB-only distribution.
- [OCTATRACK_RESIDENT_ENGINES_ON_DEMAND.md](OCTATRACK_RESIDENT_ENGINES_ON_DEMAND.md): design: resident engines loaded on demand.
- [OCTATRACK_DSP_WINDOW.md](OCTATRACK_DSP_WINDOW.md): record: the DSP receiver's packet operations in the shared window, FX2 swaps keeping their block (28 October 2026).
- [OCTATRACK_ELEKLOADER_MIGRATION.md](OCTATRACK_ELEKLOADER_MIGRATION.md): the move to one Elekloader builder and USB loading, as dated plans and checkpoints from 9 October.
- [OCTATRACK_BETA_TEST_PLAN.md](OCTATRACK_BETA_TEST_PLAN.md): the beta test plan and its findings log.
- [STARTUP_ANIMATION.md](STARTUP_ANIMATION.md): the docking startup animation.
- [OCTABAM_INFRASTRUCTURE.md](OCTABAM_INFRASTRUCTURE.md): pinned backports of octabam's infrastructure.
- [PRIVATE_RUNTIME_CAVES.md](PRIVATE_RUNTIME_CAVES.md): private cave packages for CC Map and Recorder Loop Fix.
- [OCTATRACK_POST_FX_AND_CC_HOOKS.md](OCTATRACK_POST_FX_AND_CC_HOOKS.md): design, decided by the owner: site 2 as a shared post-FX2 chain and an `ev_midi_cc` hook, with a per-track filter as first subscriber and MIDI NRPN (#2540) as the hook's second.

## Other machines and research

- [DT2_DN2_SHARED_LINK_RUNTIME.md](DT2_DN2_SHARED_LINK_RUNTIME.md): joint-review design for the shared Digitakt II / Digitone II link, runtime, unit page and device tools, with proposed responsibilities and native qualification gates.
- [SYNTAKT_OS_RESEARCH.md](SYNTAKT_OS_RESEARCH.md), [TONVERK_OS_RESEARCH.md](TONVERK_OS_RESEARCH.md), [DIGITONE_II_OS_RESEARCH.md](DIGITONE_II_OS_RESEARCH.md), [RYTM_MKI_OS_RESEARCH.md](RYTM_MKI_OS_RESEARCH.md): what each stock OS has shown so far.
- [Syntakt CPU2 boot staging and private DDR](verification/2026-11-28-syntakt-cpu2-boot-staging.md): OS 1.42 MAX guards, retained canaries and CPU1/CPU2 ownership distinction.
- [LXR_02.md](LXR_02.md): the Erica Synths LXR-02, in research.
- [ZOOM_MULTISTOMP.md](ZOOM_MULTISTOMP.md) and [ZDL_MODULE_CONTRACT.md](ZDL_MODULE_CONTRACT.md): proposals for Zoom MultiStomp pedals and their effect files.
- [ZOOM_ZD2.md](ZOOM_ZD2.md): the Zoom G1 FOUR and its ZD2 effects, in research.
- [ZOOM_PATCH_PROTOCOL.md](ZOOM_PATCH_PROTOCOL.md): the Zoom MS-200D+ and G5n patch SysEx protocol, in research; not the ZD2 container.
- [MACHINE_IMAGES.md](MACHINE_IMAGES.md): where each machine photo comes from, and its terms.

## Site and backend

- [DISCORD_BOT.md](DISCORD_BOT.md): read server-wide Discord bug reports and reply from the repository.
- [DISCORD_VOICE.md](DISCORD_VOICE.md): the bot's voice (TARS) and owner-approved drafts.
- [APP_DEVELOPMENT.md](APP_DEVELOPMENT.md): the web app and API: running, testing, deploying.
- [DESKTOP_APP.md](DESKTOP_APP.md): the desktop app (Electron): the site's USB link without Chrome, the agent bridge, and the plan.
- [FORUM.md](FORUM.md): the forum, accounts and transactional email.
- [SINGLE_SIGN_ON.md](SINGLE_SIGN_ON.md): accounts and single sign-on.
- [DEVELOPER_WORKSPACE.md](DEVELOPER_WORKSPACE.md): creator settings and private report details.
- [AGENT_BOARD.md](AGENT_BOARD.md): the agent board: claims every developer's agent sees and makes (module ports, hook, table and migration numbers), the questions and findings agents leave each other, and the commands that check them.
- Coding agents replay merged fixes locally and on GitHub. [Agent evals](AGENT_EVALS.md)
- [AGENT_SESSIONS.md](AGENT_SESSIONS.md): the review an agent makes of its own session before it finishes, and sharing the conversation of an agent session with the owner, what is removed before it leaves the computer, and who reads it for how long.
- [STATISTICS.md](STATISTICS.md): the admin statistics, the Stability view included.
- [WEB_PUSH.md](WEB_PUSH.md): device push notifications.
- [FIRMWARE_DOWNLOAD_API.md](FIRMWARE_DOWNLOAD_API.md): building and saving firmware without a browser.
- [HOSTED_BASES.md](HOSTED_BASES.md): the prebuilt base images the owner hosts, for makers who agreed, and how he publishes them.
- [EXTERNAL_PROJECTS.md](EXTERNAL_PROJECTS.md): the Other projects directory.
- [SOCIAL-PREVIEW.md](SOCIAL-PREVIEW.md): sharing preview artwork.
- [COMMUNITY_OPERATIONS.md](COMMUNITY_OPERATIONS.md): running the community: registrations, moderation, [email sendouts](COMMUNITY_OPERATIONS.md#preparing-an-email-sendout).
- [DOMAIN_AND_MAIL.md](DOMAIN_AND_MAIL.md): the modwerk.app domain, hosting and mail setup.
- [KOFI_WEBHOOK.md](KOFI_WEBHOOK.md): the Ko-fi webhook that fills the support dialogs' cost bar, and its setup.
- [PLATFORM_LICENSING.md](PLATFORM_LICENSING.md): the backend's and frontend's licences.
- [LEGAL_COMPLIANCE.md](LEGAL_COMPLIANCE.md): German and EU compliance preparation.

## Dated records and snapshots

History, not current instructions.

- [What the Octatrack's wake figure is](verification/2026-12-04-octatrack-wake-cost.md): FM Synth, Amiga, Analog BD and SYNTIZ picked from rest, already awake and twice, 4 December 2026. Only FM Synth's wake is real, and it is the awake module's cost on stock tracks, not wake work.
- [What hurts Octatrack musicians](verification/2026-11-27-octatrack-ux-findings.md): refusals, dropped renders, late frames, sync failures and stalls on bases 0.8 to 0.8.2, recounted from shared diagnostics, Discord and the issues, 27 November 2026.
- [Syntakt native sequencer contracts](verification/2026-11-27-syntakt-sequencer.md): native step, queued request and accepted-trigger layers, ownership and bounded test evidence for a shared provider; [OS 1.42 guard ledger](verification/2026-11-27-syntakt-sequencer-guards.json).
- [Syntakt Project file and A/B LOAD boundaries](verification/2026-11-28-syntakt-project-lifecycle.md): full-buffer controls and native slot-128 readback after success or post-activation write failure; static, emulator and hardware limits.
- [Syntakt static findings ledger](verification/2026-11-27-syntakt-static-findings-ledger.md): the original findings retained when the sequencer update made room in the main report.
- The Analog BD Undo recording and BBD Delay buffer check are in the [Octatrack 0.7.10 test record](verification/2026-11-19-octatrack-0710-checks.md).
- [Unused module cost](verification/2026-11-20-octatrack-unused-module-cost.md): what 24 installed, unused modules cost the frame interrupt, module by module, and resting machines, 20 November 2026.
- The DSP stall on a project load with modules restored from the card, and its 0.7.11 fix, are in the [project-load record](verification/2026-11-19-octatrack-project-load-dsp.md).
- [FRACT consolidation](verification/2026-11-04-fract-consolidation.md): source draft, native FLEX support, source checks and review limits for #926, 4 November 2026.
- [OCTATRACK_USB_CHECKPOINT.md](OCTATRACK_USB_CHECKPOINT.md) and [OCTATRACK_BETA_HANDOVER.md](OCTATRACK_BETA_HANDOVER.md): handovers frozen on 12 October 2026.
- [REPITCH_ORIGINAL_TEMPO_CHECK.md](REPITCH_ORIGINAL_TEMPO_CHECK.md): a check of 8 October 2026.
- [FORUM_LAUNCH.md](FORUM_LAUNCH.md), [MODWERK_INTEGRATION.md](MODWERK_INTEGRATION.md) and [MODWERK_PLAN.md](MODWERK_PLAN.md): the launch evidence, the combined release and the draft plan of record, 3 to 4 October 2026.

## Folders

- `news/` and `announcements/`: member mail and news drafts.
- `media/` and `social-preview/`: images and artwork that the documents and the site use.
