import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { baseEffectPageHtml } from './module-pages.ts'
import { deviceModulePath } from '../src/catalog/module-links.ts'
import { DT2_BASE_EFFECTS, dt2EffectUsage } from '../src/devices/dt2-base-effects.ts'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace('%BASE_URL%', './')

// The build emits this page at deviceModulePath('digitakt-ii', id) for every effect built into the base (module-pages.ts),
// so a shared link or a reload of /digitakt-ii/module/<id>/ opens the page, not 404.html.
it('gives each Digitakt II effect built into the base a static page for crawlers and shared links', () => {
  expect(DT2_BASE_EFFECTS.length).toBeGreaterThan(0)
  for (const effect of DT2_BASE_EFFECTS) {
    const path = deviceModulePath('digitakt-ii', effect.id)
    expect(path).toBe('digitakt-ii/module/' + effect.id + '/')
    const page = baseEffectPageHtml(html, effect, 'module-thumbnails/' + effect.id + '-hash.jpg', './')
    expect(page).toContain('<base href="../../../" />')
    expect(page).toContain('<link rel="canonical" href="https://modwerk.app/' + path + '" />')
    expect(page).toContain('<meta property="og:image" content="https://modwerk.app/module-thumbnails/' + effect.id + '-hash.jpg" />')
    expect(page).toContain('<h1>' + effect.title + ' for Elektron Digitakt II</h1>')
    for (const line of dt2EffectUsage(effect)) expect(page).toContain(line)
    expect(page).not.toContain('name="robots"')
  }
})
