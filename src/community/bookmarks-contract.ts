// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
/** How many modules one member may bookmark. */
export const BOOKMARK_LIMIT = 500
/** What a visitor pressed after choosing a bookmark: the bookmark is saved once they are signed in. */
export type BookmarkClaim = 'create-account' | 'sign-in'
export type BookmarksAnswer = { ids: string[]; newAccount?: boolean }
