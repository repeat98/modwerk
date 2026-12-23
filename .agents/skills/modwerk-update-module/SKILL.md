---
name: modwerk-update-module
description: Change, fix or update a Modwerk module the developer wrote or maintains, through the version, release notes, private build, hardware evidence and release. Use when a developer wants to improve or update their own module; for a numbered report use /modwerk-fix-issue.
---

# /modwerk-update-module

For a new Octatrack feature, apply `docs/module-guides/README.md#keep-the-coldfire-cheap` before claiming the change or planning code. Refuse heavy ColdFire designs and agree on a credible light alternative first.

1. **Whose module?** Read its manifest. If the developer is neither its author nor a listed maintainer, they need the author's OK first (`docs/DEVELOPER_WORKFLOW.md#ask-the-author-first`). Stop until they have it.
   - Read its claim on the agent board (`npm run board -- list module <machine>/<id>`). If someone else holds it, they are changing it already: stop, ask them yourself (`npm run board -- ask module <machine>/<id> "…"`) and tell the developer who and that you asked. Otherwise claim it with a one-line note of the change: `npm run board -- claim module <machine>/<id> --note "…"`. Read the open questions and findings on it (`npm run board -- messages module <machine>/<id>`), answer the ones waiting for you, and use what bears on the change.
2. **Read** `docs/MODULE_AUTHOR_UPDATES.md`, then the module's README, TESTING, manifest and category guide.
3. **Change it.** First check it is an update: a change that would make saved projects play differently (a control removed, moved, replaced or given other meanings for its existing values, or a clearly different sound at the same settings; a rename with the same function stays an update but goes to owner review) ships as a new module instead (`docs/MODULE_AUTHOR_UPDATES.md#updates-keep-saved-work`). Say so before building it. Pick the next semantic version and write that version's own release notes in `src/community/module-changelogs/<id>.json`, keeping the earlier entries. A changed control or page gets new screenshots, captioned as one short instruction each (`docs/MODULE_UI_CAPTURES.md#write-a-short-screenshot-walkthrough`).
4. **Build and test.** Build the exact private image and test it with `/modwerk-test-on-unit`, which runs `docs/TEST_PROCEDURE.md` and the edge cases this change creates: your own tests on their unit first, then concrete steps for the developer.
   - Record only the results they report as the developer's: several instances, slot and core isolation, and persistence where it applies. Your own readings go in as yours.
   - Emulator results never count as hardware evidence.
5. **Release,** once the developer says testing is done (until then, push to a draft pull request, `gh pr create --draft`, which nothing merges). Review the change as the owner would, against the pull request worker's checklist (`docs/MAINTENANCE.md#pull-request-worker`), and fix what applies. Run `/modwerk-pr-ready` (with `-- --author <login>` for an Octatrack, Digitakt or Digitone module; on the other machines without it for a code or package change, and a maintainer merges), then mark the draft ready.
   - A registered author checks the release boxes only after verifying the evidence personally; never check them for them. Missing, failed or untested required checks block automatic publication.
   - Link a report with `Related to #<number>`, never a closing keyword.
   - Tell them that publishing notifies the module's followers, by email too unless they opted out.
6. **After the merge,** verify the live version and a saved download. A push or merge alone never resolves a report: only the published download, with the fix confirmed on their unit, does.
