// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

// Setup and the device hub must start even if the separate configuration
// page cannot load its general catalogue.
vi.mock('./engine/elekloader/machine-build', () => { throw new Error('General catalogue unavailable') })

afterEach(() => { vi.unstubAllGlobals() })

it('loads the app and Digitakt II tools without the general firmware planner', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const { default: App } = await import('./App')
  const { Dt2BaseDialog, Dt2Hub, Dt2Sync } = await import('./components/beta')
  for (const component of [App, Dt2BaseDialog, Dt2Hub, Dt2Sync]) expect(component).toBeTypeOf('function')
})
