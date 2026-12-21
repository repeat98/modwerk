import { buildSync } from 'esbuild'
import { verify } from './test.js'
import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const out = resolve(process.argv[2] || join(tmpdir(), 'float-preview'))
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = (name) => readFileSync(name, 'utf8')
const zig = process.env.ZIG || 'zig'
const run = (...args) => execFileSync(zig, args, { stdio: 'inherit' })
const dir = mkdtempSync(join(tmpdir(), 'float-'))
try {
  const obj = join(dir, 'engine.o'),
    wasm = join(dir, 'engine.wasm')
  run('cc', '-target', 'wasm32-freestanding', '-O3', '-nostdlib', '-c', 'engine.c', '-o', obj)
  run(
    'wasm-ld',
    '--no-entry',
    '--allow-undefined',
    '--strip-all',
    obj,
    '-o',
    wasm,
    ...'init control on off stop process held active'.split(' ').map((k) => '--export=' + k),
  )
  const bytes = readFileSync(wasm)
  const bundle = (entry) =>
    buildSync({ entryPoints: [entry], bundle: true, write: false, format: 'iife' }).outputFiles[0].text
  const config = { processor: bundle('worklet.js'), binary: bytes.toString('base64') }
  const script = 'window.floatPreview=' + JSON.stringify(config) + ';\n' + bundle('preview.js')
  const html = read('preview.html').replace('<!-- script -->', () => '<script>' + script + '</script>')
  writeFileSync(join(dirname(out), 'float-worklet.js'), config.processor)
  writeFileSync(out + '.html', html)
  console.log(out + '.html')
  verify(bytes, out + '.wav')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
