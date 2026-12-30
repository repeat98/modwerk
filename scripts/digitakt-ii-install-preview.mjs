// SPDX-License-Identifier: GPL-3.0-or-later
// Run from the repository root with the local FX preview already generated.
// The two targets share an origin so the set and OS in browser storage survive the update.
// Only package bytes and public checksums are exposed. A linked OS never gets a URL.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { createServer } from 'vite'
import { DT2_INSTALL, DT2_PIN } from '../src/engine/elektron/dt2-base-catalog.ts'
import { parseCatalog } from '../src/engine/elektron/builder-catalog.ts'
import { DIGITAKT_MK2 } from '../src/engine/elektron/devices.ts'
import { oddJumpsInFiles } from '../src/engine/elektron/odd-jumps.ts'

const path = process.argv[2]
if (!path) throw new Error('Usage: node scripts/digitakt-ii-install-preview.mjs /path/to/local-builds.json')
const { first, update } = JSON.parse(readFileSync(path, 'utf8'))
const files = new Map()
const d = DIGITAKT_MK2, release = d.releases.find(os => os.version === DT2_PIN.os)
const word = n => Number.isInteger(n) && n > 0 && n <= 0xffffffff

function target({ file: from, sha256, version, image, target: run, commit }, previous) {
  const file = basename(from)
  if (!file.endsWith('.elemod') || !/^[A-Z0-9]{4}$/.test(version) || !/^[0-9a-f]{64}$/.test(image)
      || !word(run.crc) || !word(run.bytes)) throw new Error('Expected a package, OS version tag, image SHA-256 and controller CRC and length')
  const bytes = readFileSync(resolve(dirname(path), from))
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Wrong local package for ' + version)
  const core = JSON.parse(bytes)
  if (core.id !== DT2_PIN.id || core.version !== DT2_PIN.version || !release) throw new Error('Unexpected base or OS')
  const problems = oddJumpsInFiles([{ name: file, bytes, firmware: d.key + ' ' + release.version,
    machine: { mainLoad: d.mainLoad, mainLength: release.mainLen, areas: [...Object.values(d.areas), d.ddr, d.sramCode] } }])
  if (problems.length) throw new Error(problems.join('\n'))
  const source = { repo: 'repeat98/modwerk', commit, path: 'sdk/machines/digitakt-ii/elekloader/base' }
  const catalog = parseCatalog({ ...DT2_INSTALL, revision: 'local-' + sha256.slice(0, 8), about: 'Local test ' + version,
    cores: [{ ...DT2_PIN, file, sha256, source }] })
  const folder = '/digitakt-ii-base/' + sha256 + '/'
  files.set(folder + 'catalog.json', Buffer.from(JSON.stringify(catalog)))
  files.set(folder + file, bytes)
  return { catalog, version, image, target: { crc: run.crc, bytes: run.bytes }, previous }
}

const start = target(first), next = target(update, start.target)
if (start.target.crc === next.target.crc || first.sha256 === update.sha256 || first.image === update.image || start.version === next.version)
  throw new Error('The update must be a different build')

const host = '127.0.0.1', port = 5173, origin = 'http://' + host + ':' + port
const server = await createServer({
  mode: 'dt2-preview', cacheDir: 'node_modules/.cache/vite-dt2-install',
  server: { host, port, strictPort: true, cors: false, open: false },
  define: { __DT2_LOCAL_INSTALL__: JSON.stringify(start), __DT2_LOCAL_UPDATE__: JSON.stringify(next) },
  plugins: [{
    name: 'dt2-local-install', enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((request, response, pass) => {
        if (request.headers.host !== host + ':' + port || (request.headers.origin && request.headers.origin !== origin)) {
          response.statusCode = 403
          response.end()
          return
        }
        const payload = files.get(request.url.split('?')[0])
        if (!payload) return pass()
        response.setHeader('Cache-Control', 'no-store')
        response.setHeader('Content-Type', 'application/json')
        response.end(payload)
      })
    },
  }],
})
await server.listen()
console.log(start.version, origin + '/#digitakt-ii/setup')
console.log(next.version, origin + '/?dt2-update#digitakt-ii/setup')
