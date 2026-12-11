// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api } from './api'
import { BETA_TESTER_LIMIT, betaInvitationRoute } from '../config/beta-invitation'

/** GET /api/auth/beta-join: the public round's open places (0 while it is closed or the pool is full) and the pool's size. */
export type BetaPlaces = { placesLeft: number; limit: number }

/** Machines whose page is for beta testers only: for everyone else their library's Build firmware button invites into the
 * beta instead (MachinePages.tsx). Testers keep the button to the machine's page. */
export const BETA_JOIN_MACHINES: readonly string[] = ['digitakt-ii']

/** The open places, for a visitor without beta access; null while loading or when the Worker can't be reached. */
export function useBetaPlaces(enabled: boolean): BetaPlaces | null {
  const [places, setPlaces] = useState<BetaPlaces | null>(null)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    // A Worker from before the pool size was sent answers placesLeft alone; the size this page was built with stands in.
    void api<{ placesLeft: number; limit?: number }>('/auth/beta-join', { signal: controller.signal })
      .then(({ placesLeft, limit }) => { if (!controller.signal.aborted) setPlaces({ placesLeft, limit: limit ?? BETA_TESTER_LIMIT }) })
      .catch(() => {})
    return () => controller.abort()
  }, [enabled])
  return enabled ? places : null
}

/** The library button on a beta-only machine page for a visitor without beta access: Join Beta with the open places
 * (open/total), or Beta full, disabled, while no place is open (the round is closed or the pool is full). Its label starts
 * with the visible words, so speech input finds it. */
export function betaJoinButton(places: BetaPlaces | null, machine: string): { href: string | null; text: string; label: string } {
  const href = '#' + betaInvitationRoute('public'), purpose = 'to load modules onto your ' + machine
  if (!places) return { href, text: 'Join Beta', label: 'Join Beta ' + purpose }
  if (places.placesLeft > 0) return { href, text: `Join Beta ${places.placesLeft}/${places.limit}`, label: `Join Beta, ${places.placesLeft} of ${places.limit} places open, ${purpose}` }
  return { href: null, text: 'Beta full', label: `Beta full: no beta places are open right now. The ${machine} page is for beta testers; places open again when testers leave or a new round starts.` }
}
