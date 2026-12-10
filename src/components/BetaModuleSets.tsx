import { BackLink } from './BackLink'
import { ModuleSetList } from './ModuleSetList'
/** Your module sets, for every machine. Old links to a starting point (`#module-set/<id>`) open this list too. */
export function BetaModuleSets({yours}:{yours:Parameters<typeof ModuleSetList>[0]}){
 return <div className="library-page"><BackLink href="#library">Module library</BackLink><div className="page-heading"><div><h1>Module sets</h1></div></div><ModuleSetList {...yours}/></div>
}
