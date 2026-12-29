import sdkCatalog from '../../sdk/catalog.json'
import documents from '../catalog/module-documents.json'
import { describe, expect, it } from 'vitest'
import { compiledModuleSource, validateCompiledModules } from './module-build'
import { moduleCardless } from '../catalog/usb-only'
describe('source-built module identity', () => {
  it('binds compiled packages to every card-built catalog module', () => {
    const source = compiledModuleSource()
    expect(Object.keys(source.moduleVersions).sort()).toEqual(sdkCatalog.modules.map(module => module.id).filter(id => !moduleCardless(id)).sort())
    expect(source.moduleVersions.miniverb).toBe(documents.modules.find(module => module.id === 'miniverb')!.version)
    expect(source.sourceTreeSha256).toMatch(/^[a-f0-9]{64}$/)
  })
  it('rejects stale or missing compiled versions before firmware composition', () => {
    const source = { sourceCommit:null, sourceTreeSha256:'a'.repeat(64), moduleVersions:{ miniverb:'1.0.0' } }
    expect(() => validateCompiledModules(source,[{id:'miniverb',version:'1.0.1'}])).toThrow('Rebuild')
    expect(() => validateCompiledModules(source,[{id:'miniverb',version:'1.0.0'},{id:'euclid',version:'1.0.0'}])).toThrow('versions differ')
    expect(() => validateCompiledModules({...source,sourceCommit:'main'},[{id:'miniverb',version:'1.0.0'}])).toThrow('identity')
  })
})
