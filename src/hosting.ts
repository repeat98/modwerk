// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
/// <reference types="vite/client" />
declare const __PICTURE_VERSIONS__: Record<string, string>
const pictures = typeof __PICTURE_VERSIONS__ === 'undefined' ? {} : __PICTURE_VERSIONS__
/** Public files follow the Pages project path; community API is a separate origin. */
export function assetUrl(path: string) {
  const file = path.replace(/^\//, '')
  const version = Object.hasOwn(pictures, file) && pictures[file]
  return (import.meta.env?.BASE_URL ?? '/') + file + (version ? '?v=' + version : '')
}
export function communityBase(configured = import.meta.env.VITE_COMMUNITY_API_URL ?? '') {
  if (!configured) return '/api'
  const url = new URL(configured)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/api' || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) throw new Error('Community API must be an HTTPS URL ending in /api.')
  return url.href
}
export function apiUrl(path: string) {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid community route.')
  return communityBase() + path
}

export function sourceRepository(configured = import.meta.env.VITE_REPOSITORY_URL ?? '') {
  if (!configured) return ''
  const url = new URL(configured)
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password || url.search || url.hash || !/^\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/?$/.test(url.pathname)) throw new Error('Configure the Octamod GitHub repository URL.')
  return url.href.replace(/\/$/, '')
}
