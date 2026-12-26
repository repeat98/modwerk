// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STABILITY_DAYS, STABILITY_SHARE_GONE, type PublicStability, type StabilityDay, type StabilityShare } from './stability-contract'
import { StabilityAdmin } from './StabilityAdmin'
import { StabilityView } from './StabilityView'
import { api, post } from './api'

vi.mock('./api', async original => ({ ...await original<typeof import('./api')>(), api: vi.fn(), post: vi.fn() }))

const TOKEN = 'Zq3_x-'.repeat(7) + 'k'
const bucket = (start: string, index: number): StabilityDay => ({ start, closed: index < STABILITY_DAYS - 1, shown: true, hours: 10, problems: { freeze: 1, crash: 0, stall: 0 }, warnings: { hot: 1, shed: 0 }, cpuMean: 500, cpuP95: 600, dspMean: 550, dspP95: 700, dropoutShare: 0 })
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const data: PublicStability = {
  generatedAt: '2026-11-30T12:30:00.000Z', through: '2026-11-30T12:00:00.000Z', minSharers: 5, from: day(0), to: day(29),
  totals: { hours: 300, problems: null, problemsPer100h: null, warnings: null, warningsPer100h: null },
  daily: Array.from({ length: STABILITY_DAYS }, (_, index) => bucket(day(index), index)), bases: [],
}
const share = (id: string, label: string, status: StabilityShare['status'], lastViewedAt: string | null = null): StabilityShare =>
  ({ id, label, createdAt: '2026-11-30T10:00:00.000Z', expiresAt: '2026-12-30T10:00:00.000Z', revokedAt: status === 'revoked' ? '2026-12-01T09:00:00.000Z' : null, lastViewedAt, status })

let root: Root, container: HTMLDivElement, shares: StabilityShare[]
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.clearAllMocks()
  shares = [share('a1', 'Elektron', 'active', '2026-11-30T11:05:00.000Z'), share('b2', 'Old maintainer', 'revoked')]
  vi.mocked(api).mockImplementation(async path => path === '/admin/stability/shares' ? { shares } : data)
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.location.hash = '' })
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === text)
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Share in the admin Stability view', () => {
  it('makes a link, shows it once with Copy, and lists links without their secrets', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await act(async () => root.render(createElement(StabilityAdmin, {})))
    expect(api).not.toHaveBeenCalledWith('/admin/stability/shares', expect.anything()) // nothing is read until Share opens
    expect(vi.mocked(api).mock.calls.map(call => call[0])).toEqual(['/admin/stability'])
    await act(() => button('Share')!.click())
    await settle()
    expect(button('Close sharing')!.getAttribute('aria-expanded')).toBe('true')
    const rows = [...container.querySelectorAll('.stability-links-panel tbody tr')].map(row => [...row.children].map(cell => cell.textContent))
    expect(rows).toEqual([
      ['Elektron', 'Nov 30, 2026', 'Dec 30, 2026', 'Nov 30, 11:05 UTC', 'Active', 'Withdraw'],
      ['Old maintainer', 'Nov 30, 2026', 'Dec 30, 2026', 'never', 'Withdrawn Dec 1, 2026', ''],
    ])
    const select = container.querySelector<HTMLSelectElement>('.stability-links-form select')!
    expect([...select.options].map(option => option.value)).toEqual(['7', '30', '90'])
    expect(select.value).toBe('30')

    vi.mocked(post).mockResolvedValueOnce({ id: 'c3', label: 'Elektron, product team', createdAt: '2026-11-30T12:00:00.000Z', expiresAt: '2026-12-30T12:00:00.000Z', token: TOKEN })
    await act(() => type(container.querySelector<HTMLInputElement>('.stability-links-form input')!, '  Elektron, product team '))
    shares = [share('c3', 'Elektron, product team', 'active'), ...shares]
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await settle()
    expect(post).toHaveBeenCalledWith('/admin/stability/shares', { label: 'Elektron, product team', days: 30 })
    const link = container.querySelector<HTMLInputElement>('.stability-links-copy input')!
    expect(link.value).toBe(window.location.origin + window.location.pathname + '#stability-view/' + TOKEN)
    expect(container.querySelector('.stability-links-created')?.textContent).toContain('shown only now')
    expect(container.querySelectorAll('.stability-links-panel tbody tr')).toHaveLength(3)
    expect(container.querySelector('.stability-links-panel tbody')!.textContent).not.toContain(TOKEN)
    await act(() => button('Copy')!.click())
    expect(writeText).toHaveBeenCalledWith(link.value)
    expect(container.textContent).toContain('Link copied.')
    expect(document.title).not.toContain(TOKEN)

    // Once dismissed, the link is gone from the page for good.
    await act(() => button('Done')!.click())
    expect(container.innerHTML).not.toContain(TOKEN)
    expect(container.querySelector('.stability-links-form')).not.toBeNull()
  })

  it('selects the link for copying by hand when the clipboard is refused', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new DOMException('Denied', 'NotAllowedError') }) } })
    await act(async () => root.render(createElement(StabilityAdmin, {})))
    await act(() => button('Share')!.click()); await settle()
    vi.mocked(post).mockResolvedValueOnce({ id: 'c3', label: 'Maintainer', createdAt: '2026-11-30T12:00:00.000Z', expiresAt: '2026-12-07T12:00:00.000Z', token: TOKEN })
    await act(() => type(container.querySelector<HTMLInputElement>('.stability-links-form input')!, 'Maintainer'))
    const select = container.querySelector<HTMLSelectElement>('.stability-links-form select')!
    await act(() => { select.value = '7'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await settle()
    expect(post).toHaveBeenCalledWith('/admin/stability/shares', { label: 'Maintainer', days: 7 })
    const link = container.querySelector<HTMLInputElement>('.stability-links-copy input')!
    await act(() => button('Copy')!.click()); await settle()
    expect(document.activeElement).toBe(link)
    expect([link.selectionStart, link.selectionEnd]).toEqual([0, link.value.length])
    expect(container.textContent).toContain('copy it with Ctrl+C')
    // Closing the panel drops the link too.
    await act(() => button('Close sharing')!.click())
    expect(container.innerHTML).not.toContain(TOKEN)
  })

  it('withdraws a link only after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.mocked(post).mockResolvedValue({})
    await act(async () => root.render(createElement(StabilityAdmin, {})))
    await act(() => button('Share')!.click()); await settle()
    const withdraw = container.querySelector<HTMLButtonElement>('[aria-label="Withdraw the link for Elektron"]')!
    await act(() => withdraw.click()); await settle()
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('“Elektron”'))
    expect(post).not.toHaveBeenCalled()
    shares = [{ ...shares[0], status: 'revoked', revokedAt: '2026-11-30T12:00:00.000Z' }, shares[1]]
    await act(() => withdraw.click()); await settle()
    expect(post).toHaveBeenCalledWith('/admin/stability/shares/a1/revoke', {})
    expect(container.querySelector('[aria-label="Withdraw the link for Elektron"]')).toBeNull()
    expect(container.querySelector('.stability-links-panel tbody tr')?.textContent).toContain('Withdrawn')
  })
})

describe('A share link’s read-only view', () => {
  it('shows the machine tabs and every chart without the admin workspace, share controls or admin links', async () => {
    await act(async () => root.render(createElement(StabilityView, { token: TOKEN })))
    expect(api).toHaveBeenCalledWith('/stability/shared', expect.objectContaining({ headers: { 'X-Stability-Share': TOKEN } }))
    expect(vi.mocked(api).mock.calls.every(call => !String(call[0]).includes(TOKEN))).toBe(true)
    expect(container.querySelector('h1')?.textContent).toBe('Stability · shared by Modwerk')
    expect(container.querySelector('.stability-view-head p')?.textContent).toBe('A private preview of anonymous figures from the people who share diagnostics with Modwerk, updated hourly.')
    expect(container.querySelector('.stability-view-notice')?.textContent).toBe('Independent and unofficial; not affiliated with or endorsed by any instrument maker.')
    expect(container.querySelectorAll('[role="tab"]').length).toBeGreaterThan(3)
    expect(container.querySelectorAll('.stability-chart')).toHaveLength(5)
    expect([...container.querySelectorAll('.stability-chart h3')].map(title => title.textContent)).toContain('Load warnings per 100 hours')
    expect(container.querySelector('.stability-release-lines')).not.toBeNull()
    expect(button('Share')).toBeUndefined()
    expect(container.querySelector('.stability-links')).toBeNull()
    expect([...container.querySelectorAll('a')].map(link => link.getAttribute('href')).filter(href => href?.includes('admin'))).toEqual([])
    expect(container.innerHTML).not.toContain(TOKEN)
    // Another machine opens in place: the address, which holds the secret, is left alone.
    window.location.hash = 'stability-view/' + TOKEN
    await act(() => [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent === 'Digitakt mk1')!.click())
    expect(window.location.hash).toBe('#stability-view/' + TOKEN)
    expect(container.querySelector('.stability-construction .pill')?.textContent).toBe('In construction')
    expect(api).toHaveBeenCalledTimes(1)
    vi.mocked(api).mockResolvedValueOnce({ ...data, machine: 'digitakt-ii', daily: [] })
    await act(() => container.querySelector<HTMLButtonElement>('#stability-tab-digitakt-ii')!.click())
    expect(api).toHaveBeenLastCalledWith('/stability/shared?machine=digitakt-ii', expect.objectContaining({ headers: { 'X-Stability-Share': TOKEN } }))
    expect(container.textContent).toContain('Digitakt II units')
    expect(window.location.hash).toBe('#stability-view/' + TOKEN)
  })

  it('shows a friendly page and no figures for a link that expired or was withdrawn, and for one that cannot be a link', async () => {
    vi.mocked(api).mockRejectedValue(new Error(STABILITY_SHARE_GONE))
    await act(async () => root.render(createElement(StabilityView, { token: TOKEN })))
    await settle()
    expect(container.querySelector('h1')?.textContent).toBe('This link has expired or was withdrawn')
    expect(container.querySelector('.stability-chart, [role="tab"]')).toBeNull()
    vi.mocked(api).mockClear()
    await act(async () => root.render(createElement(StabilityView, { key: 'bad', token: null })))
    expect(container.querySelector('h1')?.textContent).toBe('This link has expired or was withdrawn')
    expect(api).not.toHaveBeenCalled()
    expect(container.querySelector('.stability-view-notice')?.textContent).toContain('not affiliated')
  })
})
