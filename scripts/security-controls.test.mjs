import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import ts from 'typescript'

it('limits production diagnostics to application logs', () => {
  const { config } = ts.parseConfigFileTextToJson('wrangler.worker.jsonc', readFileSync('wrangler.worker.jsonc', 'utf8'))
  expect(config.observability).toMatchObject({ redact_query_string: true, logs: { invocation_logs: false }, traces: { enabled: false } })
})

it('isolates Worker secrets from the verified build and requires main even on manual dispatch', () => {
  const { jobs } = parse(readFileSync('.github/workflows/worker.yml', 'utf8'))
  for (const job of [jobs.scope, jobs.deploy]) {
    expect(job.if).toContain("github.ref == 'refs/heads/main'")
    expect(job.if).toContain('github.ref_protected')
  }
  expect(JSON.stringify([jobs.scope, jobs.verify])).not.toContain('secrets.')
  expect(jobs.deploy).toMatchObject({ needs: 'verify', environment: 'worker-production' })
  const steps = jobs.deploy.steps
  expect(steps.some(s => s.uses?.startsWith('actions/checkout'))).toBe(false)
  expect(steps.some(s => s.run?.includes('sha256sum --check') && s.run.includes('--ignore-scripts'))).toBe(true)
  expect(steps.filter(s => s.env?.CLOUDFLARE_API_TOKEN).map(s => s.run)).toEqual([
    expect.stringContaining('d1 migrations apply'), expect.stringContaining('deploy bundle/worker.js --no-bundle'),
  ])
  expect(JSON.stringify(steps)).not.toContain('secrets.CLOUDFLARE_')
})
