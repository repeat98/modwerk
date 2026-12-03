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
    <p>Every module’s gauges are read the same way: from this version’s pricing run on an Octatrack (<code>npm run device:price</code>), which each new module and each update repeats, first installed and unused, then with one instance in use. A version without its own run shows none.</p>
    <p>CPU is the share of an audio frame the ColdFire’s frame interrupt gains, and DSP core the load a DSP core gains. The lit part of the arc runs from at rest to in use.</p>
    <p>DSP memory is what the priced package takes on the DSP cores for one instance: its code, claimed data, state and delay buffer. At rest it takes none, since the base loads DSP code only when it is picked.</p>
    <dl>{indicators.map(indicator => {
      const href = indicator.source && (indicator.sourceInModwerk ? repository + indicator.source : resourceSource(id, indicator.source))
      return <div key={indicator.id}>
        <dt>{indicator.label} <span>{indicator.status}</span></dt>
        <dd>
          {indicator.description} {href && <a href={href} target="_blank" rel="noreferrer">Read record ↗</a>}
        </dd>
      </div>
    })}</dl>
  </>} />
}
