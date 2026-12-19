import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { getRuntimePauses, isModuleAvailable, isModuleListedPaused, listedModules, moduleAvailabilityError, pausedBlock, setRuntimePauses, withPausedBlocks } from '../catalog/availability'
import { CommunityContext, emptySession } from './context'
import { ModulePauseAdmin } from './ModulePauses'

const databases: DatabaseSync[] = []
afterEach(() => { setRuntimePauses({}); for (const db of databases.splice(0)) db.close() })
const notice = { reason: 'Paused while we fix it', detail: 'Euclid is paused while we fix a problem with long patterns.' }

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  const { token } = await (await server.call('/auth/admin', 'POST', { key: 'e'.repeat(64) })).json() as { token: string }
  const pauses = async () => (await (await server.call('/module-pauses')).json() as { pauses: { moduleId: string; reason: string; detail: string }[] }).pauses
  return { ...server, token, pauses }
}

describe('module pauses set from the site', () => {
  it('lets only an administrator pause a module, and every visitor reads the pause', async () => {
    const f = await fixture()
    expect((await f.call('/admin/module-pauses/euclid', 'PUT', notice)).status).toBe(403)
    expect(await f.pauses()).toEqual([])
    expect((await f.call('/admin/module-pauses/euclid', 'PUT', notice, '', f.token)).status).toBe(200)
    expect(await f.pauses()).toMatchObject([{ moduleId: 'euclid', ...notice }])
    expect((await f.call('/admin/module-pauses/euclid', 'DELETE', undefined, '', f.token)).status).toBe(200)
    expect(await f.pauses()).toEqual([])
  })

  it('refuses unknown modules, pauses written in code and empty notices', async () => {
    const f = await fixture()
    expect((await f.call('/admin/module-pauses/no-such-module', 'PUT', notice, '', f.token)).status).toBe(404)
    expect((await f.call('/admin/module-pauses/poly8', 'PUT', notice, '', f.token)).status).toBe(409)
    expect((await f.call('/admin/module-pauses/euclid', 'PUT', { reason: '', detail: notice.detail }, '', f.token)).status).toBe(400)
  })

  it('makes the build check refuse a paused module until it is resumed', async () => {
    const f = await fixture()
    const build = () => f.call('/auth/build-access', 'POST', { moduleIds: ['euclid', 'miniverb'] })
    expect((await build()).status).toBe(200)
    await f.call('/admin/module-pauses/euclid', 'PUT', notice, '', f.token)
    const refused = await build()
    expect(refused.status).toBe(403)
    expect((await refused.json() as { error: string }).error).toContain('Euclid')
    await f.call('/admin/module-pauses/euclid', 'DELETE', undefined, '', f.token)
    expect((await build()).status).toBe(200)
  })

  it('lists a module paused on the site with its add button locked, as POLY8 is', () => {
    expect(isModuleAvailable('euclid')).toBe(true)
    setRuntimePauses({ euclid: notice })
    expect(isModuleAvailable('euclid')).toBe(false)
    expect(isModuleListedPaused('euclid')).toBe(true)
    expect(listedModules().some(module => module.id === 'euclid')).toBe(true)
    expect(pausedBlock('euclid')).toMatchObject({ kind: 'paused', ...notice })
    expect(withPausedBlocks({}).euclid).toMatchObject({ kind: 'paused', reason: notice.reason })
    expect(moduleAvailabilityError(['euclid'])).toContain('Euclid')
    // The Worker passes its own copy, whatever this tab holds.
    expect(moduleAvailabilityError(['euclid'], false, {})).toBe('')
    setRuntimePauses({})
    expect(getRuntimePauses()).toEqual({})
    expect(isModuleAvailable('euclid')).toBe(true)
  })

  it('shows the pause control to administrators only', () => {
    const render = (admin: boolean) => renderToStaticMarkup(createElement(CommunityContext.Provider, { value: { session: { ...emptySession, available: true, admin }, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } }, createElement(ModulePauseAdmin, { id: 'euclid', name: 'Euclid' })))
    expect(render(false)).toBe('')
    expect(render(true)).toContain('Pause downloads')
    setRuntimePauses({ euclid: notice })
    expect(render(true)).toContain('Resume downloads')
    expect(renderToStaticMarkup(createElement(CommunityContext.Provider, { value: { session: { ...emptySession, available: true, admin: true }, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } }, createElement(ModulePauseAdmin, { id: 'poly8', name: 'POLY8' })))).toContain('src/catalog/availability.ts')
  })
})
