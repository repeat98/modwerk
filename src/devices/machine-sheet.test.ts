import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const devices = readFileSync(new URL('./devices.css', import.meta.url), 'utf8')

// devices.css arrives with the lazily loaded workspace, after styles.css, so a rule there of equal specificity wins.
// Its `.machine-menu` dropdown rule once beat the phone sheet and squashed the machine chooser into a strip mid-screen.
describe('phone machine chooser sheet', () => {
  it('outranks the desktop dropdown rule whatever order the stylesheets load in', () => {
    expect(devices).toMatch(/^\.machine-menu \{ position: absolute;/m)
    const sheet = styles.split('\n').find(line => line.includes('.library-machine-menu') && line.includes('position: fixed')) ?? ''
    expect(sheet).toContain('.machine-menu.library-machine-menu')
  })
})
