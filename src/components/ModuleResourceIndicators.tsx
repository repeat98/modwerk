import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import { moduleResourceIndicators } from '../catalog/resource-indicators'
import { resourceSource } from '../catalog/resources'
import { ModuleResourceSummary } from './ModuleResourceSummary'
import { issueRepository } from '../community/report-context'

export function ModuleResourceIndicators({ id }: { id: string }) {
  const document = MODULE_DOCUMENTS_BY_ID[id]
  const repository = issueRepository() + '/blob/main/'
  const indicators = moduleResourceIndicators(document)
  return <ModuleResourceSummary heading="Resource usage" indicators={indicators} evidence={<>
    <h3>How to read the gauges</h3>
    <p className="resource-evidence-date">v{document.version}</p>
    <p>Every figure comes from the module’s pricing run on an Octatrack (<code>npm run device:price</code>), which each new module and each update repeats. A gauge whose run was of an earlier version names that version.</p>
    <p>CPU is the share of an audio frame the ColdFire’s frame interrupt gains, and DSP core the load a DSP core gains, from installed and unused to in use. The lit part of the arc runs between the two. A machine shows what the base books for one to four tracks of it.</p>
    <p>DSP memory is what the priced package takes on the DSP cores: its code, claimed data, state and delay buffer, from one instance to every slot it can take.</p>
    <dl>{indicators.map(indicator => {
      const href = indicator.source && (indicator.sourceInModwerk ? repository + indicator.source : resourceSource(id, indicator.source))
      return <div key={indicator.id}>
        <dt>{indicator.label} <span>{indicator.status}</span></dt>
        <dd>
          {indicator.description} {href && <a href={href} target="_blank" rel="noreferrer">Read record ↗</a>}
          {indicator.benchmark && <p>{indicator.benchmark.value} ({indicator.benchmark.basis}). <a href={repository + indicator.benchmark.source} target="_blank" rel="noreferrer">Benchmark record ↗</a></p>}
        </dd>
      </div>
    })}</dl>
  </>} />
}
