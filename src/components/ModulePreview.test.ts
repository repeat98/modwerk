import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MODULES } from '../catalog/modules'
import { ModulePreview } from './ModulePreview'

describe('module previews', () => {
  // module-sleeves.test.ts checks that each of these files exists.
  it('shows every catalog module\'s sleeve, on its card, as a thumbnail and on its page', () => {
    for (const module of MODULES) for (const props of [{ card: true }, { compact: true }, {}])
      expect(renderToStaticMarkup(createElement(ModulePreview, { id: module.id, ...props }))).toContain('/module-sleeves/' + module.id + '.svg')
  })
})
