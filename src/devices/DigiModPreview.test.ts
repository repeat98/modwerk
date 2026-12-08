import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DIGI_MODS } from './digi-mods'
import { DigiModPreview } from './DigiModPreview'

describe('Digitakt and Digitone module previews', () => {
  // module-sleeves.test.ts checks that each of these files exists.
  it('show each module\'s sleeve under its library id', () => {
    for (const mod of DIGI_MODS)
      expect(renderToStaticMarkup(createElement(DigiModPreview, { mod })), mod.device + '/' + mod.id).toContain('/module-sleeves/' + mod.device + '-' + mod.id + '.svg')
  })
})
