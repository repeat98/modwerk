import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Plugin } from 'vite'

const catalogs = new Map([
  ['/src/catalog/module-documents.json', 'octatrack'],
  ['/src/catalog/machine-modules.json', 'machines'],
  ['/src/community/module-changelogs.json', 'changelogs'],
])

// Keep the same imports for the site, Node tools and Worker. Only the production
// browser build gets the catalogs as independently content-hashed Vite assets.
export function workspaceCatalogs(): Plugin {
  return {
    name: 'modwerk-workspace-catalogs', apply: 'build', enforce: 'post',
    // Hash and ship the compact JSON, without the indentation used in the repository.
    load: { order: 'pre', handler(id) {
      if (!id.endsWith('.json?url')) return
      const file = id.slice(0, -4)
      if (![...catalogs.keys()].some(path => file.endsWith(path))) return
      const source = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
      const ref = this.emitFile({ type: 'asset', name: basename(file), source })
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref
    } },
    transform(_code, id) {
      for (const [path, name] of catalogs) {
        if (id.endsWith(path)) return `export { ${name} as default } from '/src/workspace-data.ts'`
      }
    },
  }
}
