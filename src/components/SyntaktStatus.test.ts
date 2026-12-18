// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { linkFrame } from '../engine/elektron/link-wire'
import { SyntaktStatus } from './SyntaktStatus'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('requests SysEx permission on Connect and displays the running build', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const input = {
    name: 'Elektron Syntakt',
    onmidimessage: null as ((event: { data: Uint8Array }) => void) | null,
  }
  const send = vi.fn((request: number[]) => {
    input.onmidimessage?.({ data: linkFrame(request[6], 0x41, [0, 0x16, 1, 42, 77, 87, 85, 49]) })
  })
  const request = vi.fn(async () => ({
    inputs: new Map([['input', input]]),
    outputs: new Map([['output', { name: input.name, send }]]),
  }))
  vi.stubGlobal('navigator', { requestMIDIAccess: request })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(createElement(SyntaktStatus)))
    expect(request).not.toHaveBeenCalled()
    await act(async () => container.querySelector('button')!.click())
    expect(request).toHaveBeenCalledWith({ sysex: true })
    expect(send).toHaveBeenCalledTimes(1)
    expect([...container.querySelectorAll('dd')].map(item => item.textContent)).toEqual(['Modwerk', 'MWU1', '1.42'])
    expect(input.onmidimessage).toBeNull()
  } finally {
    await act(async () => root.unmount())
  }
})
