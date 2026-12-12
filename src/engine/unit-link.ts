// SPDX-License-Identifier: GPL-3.0-or-later
// What the shared unit pages (the hub, the sidebar's status, the sync dialog) ask of a machine's link: the Octatrack's
// own members (octatrack-link.ts), so its link is one as it is, and a machine on another transport implements the same
// state machine (the Digitakt II's over USB MIDI, elektron/dt2-unit-link.ts). Machine-only reads (the Octatrack's
// self-test, screen, backups, base slots) stay on its own link, and the pages that use them stay its own.
import type { OctatrackLink } from './elekloader/octatrack-link'
import type { Dt2Link } from './elektron/dt2-unit-link'

export type UnitLink = Pick<OctatrackLink, 'subscribe' | 'getState' | 'start' | 'connect' | 'retry' | 'noWebUsb' | 'liveSet' | 'update' | 'cancel' | 'reconnected' | 'keep' | 'undo'>
export type UnitMachine = 'octatrack' | 'digitakt-ii'

/** Both links are UnitLinks: a change to either that breaks the shared pages fails here. */
export type LinksAreUnitLinks = [OctatrackLink extends UnitLink ? true : never, Dt2Link extends UnitLink ? true : never]
const proof: LinksAreUnitLinks = [true, true]
void proof
