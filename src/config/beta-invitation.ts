// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// The risk text a tester accepts (BetaInvitationPage.tsx, BetaJoinPrompt.tsx). A new text needs a new version.
export const BETA_RISKS_VERSION = 'modwerk-beta-risks-2026-12-11'
// Only the current text admits. A page loaded before it changed showed the old risks (before 2026-12-11 without the
// Digitakt II recovery notice), so the Worker refuses it and the invitation page asks for a reload.
export const betaRisksAccepted = (version: unknown) => version === BETA_RISKS_VERSION
export const BETA_INVITATION_PLACEHOLDER = '{{beta-invitation}}'
// One pool for every machine. The database triggers hold the same number (migrations/0120_beta_pool_140.sql): change both.
export const BETA_TESTER_LIMIT = 140
export const betaInvitationRoute = (campaign: string) => 'beta/join/' + campaign
