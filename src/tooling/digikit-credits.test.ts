// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CreditsPage } from '../components/CreditsPage'
import { kitNotice } from '../../scripts/elekloader-vendor.ts'

const project = 'https://github.com/ElekLabs/digikit'
const credit = 'digikit by Em D - ' + project
const read = (file: string) => readFileSync(file, 'utf8')

it('shows Digikit’s attribution and the source history on the public credits page', () => {
  const page = renderToStaticMarkup(createElement(CreditsPage))
  expect(page).toContain(`href="${project}"`)
  expect(page).toContain(credit)
  expect(page).toContain('/sdk/imports/DIGIKIT.md')
})

it('ships the Digikit credit alongside Elekloader’s original notice in both formats', () => {
  const shipped = read('vendor/licenses/elekloader.txt')
  const original = shipped.slice(shipped.indexOf('elekloader\nCopyright'))
  expect(original).toContain('dt2/elz.py, by Em D')
  expect(original).toContain('emu/cfisa.py, by irpina')
  expect(shipped).toBe(kitNotice(original))
  for (const ext of ['html', 'txt']) {
    const notices = read('public/licenses/THIRD_PARTY_NOTICES.' + ext)
    expect(notices).toContain(credit)
    expect(notices).toContain('dt2/elz.py, by Em D')
  }
})
