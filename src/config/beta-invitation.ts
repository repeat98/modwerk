// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// The risk text a tester accepts (BetaInvitationPage.tsx, BetaJoinPrompt.tsx). A new text needs a new version.
export const BETA_RISKS_VERSION = 'modwerk-beta-risks-2026-12-11'
// The text before it, still accepted by the Worker: the site and the Worker deploy separately, so for a few minutes a
// page of one version talks to a Worker of the other. Remove it with the next change of the risk text.
export const BETA_RISKS_PREVIOUS = 'modwerk-beta-risks-2026-10-16'
export const betaRisksAccepted = (version: unknown) => version === BETA_RISKS_VERSION || version === BETA_RISKS_PREVIOUS
export const BETA_INVITATION_PLACEHOLDER = '{{beta-invitation}}'
// One pool for every machine. The database triggers hold the same number (migrations/0120_beta_pool_100.sql): change both.
export const BETA_TESTER_LIMIT = 100
export const betaInvitationRoute = (campaign: string) => 'beta/join/' + campaign
