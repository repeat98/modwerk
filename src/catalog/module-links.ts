// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
/** Public names can change without changing native module or saved configuration IDs. */
export function moduleSlug(id: string) { return id === 'synth' ? 'fm-synth' : id }
export function moduleIdFromSlug(slug: string) { return slug === 'fm-synth' ? 'synth' : slug }
export function modulePath(id: string) { return 'module/' + moduleSlug(id) + '/' }

const deviceAliases = [
  { device: 'analog-four-mkii', id: 'euclid-notes', slug: 'scale-loom' },
  { device: 'digitakt-ii', id: 'elastic', slug: 'loop' },
]

export function deviceModuleIdFromSlug(device: string, slug: string) {
  return deviceAliases.find(alias => alias.device === device && alias.slug === slug)?.id ?? slug
}

export function deviceModuleSlug(device: string, id: string) {
  return deviceAliases.find(alias => alias.device === device && alias.id === id)?.slug ?? id
}

export function deviceModulePath(device: string, id: string) {
  return `${device}/module/${deviceModuleSlug(device, id)}/`
}
