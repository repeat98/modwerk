// SPDX-License-Identifier: GPL-3.0-or-later
// Read-only leads for the device skills. A mention alone is never a review or a merge decision.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const names = {
  'digitakt-ii': /\b(?:digitakt|dt) *(?:mk *)?(?:ii|2)\b/i,
  octatrack: /\b(?:octatrack|octabam|ot)\b/i,
  'analog-rytm-mkii': /\b(?:rytm(?! *(?:mk *)?(?:i|1)\b)|(?:rytm|ar) *(?:mk *)?(?:ii|2))\b/i,
  'model-cycles': /\b(?:model *:? *cycles|m:c|mc)\b/i,
}

const otModules = new Set(JSON.parse(readFileSync(new URL('../sdk/catalog.json', import.meta.url))).modules.map(m => m.id))

function matchDevice(machine, item) {
  const pattern = names[machine]
  const matches = text => text && pattern.test(text.replace(/[-_]/g, ' '))
  const { title, body, labels, comments, files, headRefName, baseRefName } = item
  // The same effect can ship on several instruments. The report's Device row identifies the affected unit.
  const device = !files && body.match(/^\|\s*Device\s*\|\s*([^|\n]+)/im)?.[1]
  if (device) {
    if (matches(device)) return 'device'
    if (Object.values(names).some(name => name.test(device))) return null
    // A Rytm report's row is only "MKII · OS 1.74": its module ids name the instrument, the one in the title or,
    // for a whole configuration, the listed ones. The rest of the title is the reporter's own text.
    const listed = body.split('### Modules in this configuration')[1]?.split('###')[0] ?? ''
    const ids = [title.match(/^\[([^\]]+)\]/)?.[1], ...Array.from(listed.matchAll(/^- `([^`]+)`/gm), m => m[1])]
    return ids.some(matches) ? 'module' : null
  }

  const file = files?.nodes.find(({ path }) => {
    // A copy of core-dt2 under the Digitone II belongs to that machine.
    if (path.startsWith('sdk/machines/')) return path.startsWith('sdk/machines/' + machine + '/')
    if (path.startsWith('sdk/effects/')) return machine === 'digitakt-ii'
    if (path === 'sdk/catalog.json') return machine === 'octatrack'
    return matches(path.replace(/([a-z0-9])([A-Z])/g, '$1 $2'))
  })
  if (file) return file.path
  if (matches(headRefName) || matches(baseRefName)) return 'branch'
  if (labels.nodes.some(({ name }) => matches(name) ||
    (machine === 'octatrack' && name.startsWith('module:') && otModules.has(name.slice(7))))) return 'label'
  if (matches(title)) return 'title'
  if (matches(body)) return 'description'
  if (comments.nodes.some(({ body }) => matches(body))) return 'comment'
  return null
}

function github(...args) {
  return JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
}

// Page the two queues independently. Looking at changed paths also catches releases titled only with a module name.
function list(kind, api) {
  const fields = kind === 'pullRequests' ? 'isDraft headRefName baseRefName headRefOid changedFiles files(first:100) { nodes { path } }' : ''
  const query = `query($endCursor:String) {
    repository(owner:"repeat98", name:"modwerk") {
      ${kind}(states:OPEN, first:50, after:$endCursor, orderBy:{field:UPDATED_AT,direction:DESC}) {
        nodes { number title url createdAt updatedAt author { login } body labels(first:100) { nodes { name } }
          comments(last:3) { nodes { body } } ${fields} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`
  return api('graphql', '-f', 'query=' + query).flatMap(page => page.data.repository[kind].nodes)
}

function select(machine, items) {
  const queue = []
  for (const item of items) {
    const match = matchDevice(machine, item)
    if (!match) continue
    const { number, title, url, createdAt, updatedAt, author, isDraft, headRefOid, headRefName, baseRefName } = item
    queue.push({ number, title, url, createdAt, updatedAt, author: author?.login, match, isDraft, headRefOid, headRefName, baseRefName })
  }
  return queue.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function deviceQueue(machine, api = github) {
  if (!Object.hasOwn(names, machine)) throw new Error('Choose a machine from ' + Object.keys(names).join(', '))
  const issues = list('issues', api), prs = list('pullRequests', api)
  const incomplete = []
  for (const pr of prs) {
    if (pr.files.nodes.length >= pr.changedFiles || matchDevice(machine, pr)) continue
    // GitHub caps the files endpoint at 3,000. Flag anything we cannot rule out for a manual look.
    if (pr.changedFiles <= 3000) {
      const paths = api('repos/repeat98/modwerk/pulls/' + pr.number + '/files?per_page=100').flat()
      pr.files.nodes = paths.map(({ filename }) => ({ path: filename }))
    }
    if (pr.files.nodes.length < pr.changedFiles) incomplete.push(pr.url)
  }
  return { machine, scanned: { issues: issues.length, prs: prs.length }, incomplete, items: select(machine, [...issues, ...prs]) }
}

if (import.meta.main) console.log(JSON.stringify(deviceQueue(process.argv[2])))
