// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { isBetaModule } from '../catalog/availability'

// The Digitakt II library is visible to everyone, but only beta members can
// install. Match the community ID even if the Worker predates this module.
export function isBetaRelease(id: string) {
  return id.startsWith('digitakt-ii-') || isBetaModule(id)
}
