import { expect, it } from 'vitest'
import catalog from '../../sdk/catalog.json'
import { MODULES } from './modules'
import machines from './module-machines.json'
import documents from './machine-modules.json'

it('resolves the same Octatrack routes and machine previews before the full library loads', () => {
  expect(catalog.modules.map(item => item.id)).toEqual(MODULES.map(item => item.id))
  expect(machines).toEqual([...new Set(documents.modules.map(item => item.machine))])
})
