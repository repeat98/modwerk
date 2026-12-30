// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Session } from './api'
import { USB_LINK } from '../engine/protocol'
import { OCTATRACK_BASE_RELEASED } from '../config/octatrack-base'
/** Access follows the server session, never a username or locally stored preference. */
export function hasBetaAccess(session: Session) {
  return !!(session.user?.verified && session.user.username && (session.user.betaTester || session.admin))
}
/** What is still in the beta beyond the Octatrack base path, such as another machine's beta-only pages (the Zoom
 * pedals'): beta testers, verified administrators and every dev build (`released`). It follows the session, so revoking
 * beta access turns it off. */
export function hasBetaUi(session: Session, released = USB_LINK) {
  return released || hasBetaAccess(session)
}
/** The Octatrack base path's interface: module sets, the Your Octatrack hub, the USB link with its sync dialog and the
 * base install. Beta testers, verified administrators and every dev build, and everyone once OCTATRACK_BASE_RELEASED
 * (`released`) is on; everyone else sees main's. It follows the session, so revoking beta access turns it off. */
export function hasOctatrackBase(session: Session, released = OCTATRACK_BASE_RELEASED || USB_LINK) {
  return released || hasBetaAccess(session)
}
/** What leaving the beta (Your account) takes away: beta modules and beta-only pages, and, until the Octatrack base path is
 * released to everyone (OCTATRACK_BASE_RELEASED), that path too. */
export const leaveBetaQuestion = (released = OCTATRACK_BASE_RELEASED) => released
  ? 'Leave the beta? Beta modules and the beta-only pages go away for your account. Your Octatrack page, the base and USB sync stay. If you want back in later, just ask me on Discord.'
  : 'Leave the beta? The beta modules and the Octatrack USB page go away for your account. If you want back in later, just ask me on Discord.'
/** Whether this browser can reach a unit over USB at all: WebUSB in a secure context, on a computer (not a phone or a
 * touch-only tablet). Firefox, Safari and phones can't, whatever the session allows. */
export function browserHasUsb(touchOnly: boolean, mobile = false) {
  return !touchOnly && !mobile && typeof window !== 'undefined' && window.isSecureContext && typeof navigator !== 'undefined' && 'usb' in navigator
}
/** The Octatrack USB link, its status, the update flow and the base install prompt: the Octatrack base path on a computer. */
export function hasUsbLinkAccess(session: Session, touchOnly: boolean, released = OCTATRACK_BASE_RELEASED || USB_LINK) {
  return !touchOnly && hasOctatrackBase(session, released)
}
