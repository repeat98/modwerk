// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CommunityContext } from '../community/context'
import { ModuleDetailLayout } from './ModuleDetailLayout'

const id = 'digitakt-ii-elastic', path = '/api/modules/' + id
const member = { id: 'tester', displayName: 'Tester', username: 'tester', verified: true, betaTester: true }
const context = { session: { user: member, available: true, admin: false }, catalog: [], developer: null,
  refresh: async () => {}, refreshDeveloper: async () => {} }
let root: Root, host: HTMLElement
const click = (label: string) => act(async () => {
  const button = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === label)
  expect(button, label).toBeDefined()
  button!.click()
})
function show(moduleId = id) {
  return act(async () => root.render(createElement(CommunityContext.Provider, { value: context },
    createElement(ModuleDetailLayout, {
      id: moduleId, title: 'LOOP', family: 'Machine', detail: 'SRC', author: 'Tester', authorUrl: '', description: 'Time-stretch loops.',
      selected: false, onToggle: () => {}, backHref: '#digitakt-ii', backLabel: 'Modules', preview: null, resources: null,
      guide: 'Play a drum loop', issueReport: () => null,
    }))))
}

function service() {
  const state = { overview: 404, updates: 404, following: false }
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const route = new URL(input, location.href).pathname
    requests.push((init.method ?? 'GET') + ' ' + route)
    if (route.endsWith('/updates')) {
      if (state.updates === 404) return Response.json({ error: 'Update notifications are available for catalog modules.' }, { status: 404 })
      if (init.method === 'PATCH') state.following = JSON.parse(String(init.body)).enabled
      return Response.json({ enabled: state.following })
    }
    if (route.endsWith('/issues')) return Response.json({ openCount: 0, closedCount: 0, issues: [] })
    if (route.endsWith('/support')) return Response.json({ koFiUrl: '' })
    if (route.endsWith('/working-reports')) return Response.json({ versions: [] })
    if (state.overview !== 200) return Response.json({ error: state.overview === 404 ? 'Module not found.' : 'Access denied.' }, { status: state.overview })
    return Response.json({ likes: 0, liked: false, media: [], worksReports: 5, discussionCount: 2 })
  })
  return { state, requests }
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('main')
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals() })

it('keeps LOOP playable while the API catalog lags, then loads community actions on retry', async () => {
  const { state, requests } = service()
  await show()
  expect(host.textContent).toContain('Community features for LOOP are still syncing.')
  expect(host.textContent).toContain('Play a drum loop')
  expect(host.querySelector('.module-configure-action:enabled')).toBeTruthy()
  expect(host.querySelector('.media-gallery img')).toBeTruthy()
  for (const tab of ['Issues', 'Discussion', 'Changelog', 'Overview']) {
    await act(async () => host.querySelector<HTMLButtonElement>('#tab-' + tab)!.click())
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0)
    expect(host.textContent?.match(/Check again/g)).toHaveLength(1)
    if (tab === 'Changelog') expect(host.textContent).toContain('LOOP time-stretches')
  }
  expect(requests.filter(r => r === 'GET ' + path)).toHaveLength(1)
  expect(requests.some(r => /\/(updates|issues|changelog)$/.test(r))).toBe(false)
  state.overview = state.updates = 200
  await click('Check again')
  expect(host.textContent).not.toContain('still syncing')
  expect(host.textContent).toContain('5 members report')
  expect(requests).toContain('GET ' + path + '/issues')
  expect(requests).toContain('GET ' + path + '/updates')
  expect(requests.some(r => r.startsWith('PATCH'))).toBe(false)
  await click('Follow updates')
  expect(state.following).toBe(true)
  expect(host.textContent).toContain('Following')
})

it('recovers automatically on focus without changing a subscription', async () => {
  const { state, requests } = service()
  await show()
  state.overview = state.updates = 200
  state.following = true
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(host.textContent).toContain('Following')
  expect(requests.some(r => r.startsWith('PATCH'))).toBe(false)
})

it.each([[id, 403, 'Access denied.'], ['missing-contribution', 404, 'Module not found.']] as const)(
  'preserves genuine errors for %s (HTTP %i)', async (moduleId, status, message) => {
    const { state } = service()
    state.overview = status
    state.updates = 200
    await show(moduleId)
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(message)
    expect(host.textContent).not.toContain('still syncing')
  })


it('rechecks the subscription if only the updates API is behind, without a blind PATCH', async () => {
  const { state, requests } = service()
  state.overview = 200
  await show()
  expect(host.textContent).toContain('Update notifications are still syncing.')
  expect(host.textContent).not.toContain('available for catalog modules')
  expect(host.querySelector('[role="alert"]')).toBeNull()
  state.updates = 200
  state.following = true
  await click('Check again')
  expect(host.textContent).toContain('Following')
  expect(requests.some(r => r.startsWith('PATCH'))).toBe(false)
})
