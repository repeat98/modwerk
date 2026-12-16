// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useSyncExternalStore } from 'react'
import { getRuntimePauses, setRuntimePauses, subscribeRuntimePauses, type ModulePauses } from '../catalog/availability'
import { api, onCommunityReconnect, post } from './api'
import { communityBase } from '../hosting'

/** One module an administrator paused from the site (server/module-pauses.ts). */
export type ModulePause = { moduleId: string; reason: string; detail: string; pausedAt: string }
type Answer = { pauses: ModulePause[] }

// The last answer, so the first paint already locks a paused module; the Worker's answer replaces it.
const cacheKey = () => 'modwerk.module-pauses:' + communityBase()
let listed: ModulePause[] = []
function apply(pauses: ModulePause[]) {
  listed = pauses
  const next: ModulePauses = Object.fromEntries(pauses.map(pause => [pause.moduleId, { reason: pause.reason, detail: pause.detail }]))
  setRuntimePauses(next)
  try { localStorage.setItem(cacheKey(), JSON.stringify(pauses)) } catch { /* private mode: the next load asks again */ }
}
function valid(value: unknown): value is ModulePause[] {
  return Array.isArray(value) && value.every(item => item && typeof item.moduleId === 'string' && typeof item.reason === 'string' && typeof item.detail === 'string' && typeof item.pausedAt === 'string')
}
try { const saved = JSON.parse(localStorage.getItem(cacheKey()) ?? '[]'); if (valid(saved) && saved.length) apply(saved) } catch { /* nothing cached */ }

export async function loadModulePauses(signal?: AbortSignal) {
  const answer = await api<Answer>('/module-pauses', { signal })
  if (!signal?.aborted && valid(answer.pauses)) apply(answer.pauses)
}
/** Re-renders whatever calls it when the site's pauses change; returns them keyed by module. */
export function useModulePauses(load = false) {
  const pauses = useSyncExternalStore(subscribeRuntimePauses, getRuntimePauses, getRuntimePauses)
  useEffect(() => {
    if (!load) return
    const controller = new AbortController(), read = () => void loadModulePauses(controller.signal).catch(() => {})
    read()
    const reconnected = onCommunityReconnect(read)
    return () => { controller.abort(); reconnected() }
  }, [load])
  return pauses
}
/** The site's pauses with when each began, for the admin views. */
export function listedModulePauses() { return listed }

export async function pauseModule(id: string, reason: string, detail: string) { apply((await post<Answer>('/admin/module-pauses/' + id, { reason, detail }, 'PUT')).pauses) }
export async function resumeModule(id: string) { apply((await api<Answer>('/admin/module-pauses/' + id, { method: 'DELETE' })).pauses) }
/** The notice a new pause starts with; the administrator can change both lines before pausing. */
export function defaultPauseNotice(name: string) {
  return {
    reason: 'Paused while we fix it',
    detail: name + ' is paused while we fix a problem. You can’t add or download it until it is back. If it is already in one of your sets, remove it to build or sync that set.',
  }
}
