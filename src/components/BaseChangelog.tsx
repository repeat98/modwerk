import { issueRepository } from '../community/report-context'
import { BASE_RELEASES, baseReleaseDays, type BaseMachineId, type BaseRelease } from './base-releases'

const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })

function ReleaseDate({ machine, release }: { machine: BaseMachineId; release: BaseRelease }) {
  const date = baseReleaseDays(machine)[BASE_RELEASES[machine].indexOf(release)]
  return <time dateTime={date}>{formatDate.format(new Date(date))}</time>
}

function ArchivedRelease({ machine, release }: { machine: BaseMachineId; release: BaseRelease }) {
  return <details className="base-reference base-archived-release">
    <summary>
      <span className="base-release-heading">
        <span>{release.version && <span className="base-release-version">{release.version}</span>} {release.title}</span>
        <ReleaseDate machine={machine} release={release} />
      </span>
    </summary>
    <div><ReleaseChanges release={release} /></div>
  </details>
}

export function ReleaseChanges({ release }: { release: BaseRelease }) {
  const repository = issueRepository()
  return <>
    <dl className="base-release-changes">{release.changes.map(change => <div key={change.area + change.detail}>
      <dt>{change.area}</dt>
      <dd>
        <p>{change.detail}</p>
        {change.note && <a href={repository + '/blob/main/changelog/' + change.note + '.md'}>
          Release note<span className="sr-only"> for {change.area}</span>
        </a>}
      </dd>
    </div>)}</dl>
    <a className="base-release-source" href={repository + '/blob/main/changelog/' + release.note + '.md'}>
      {release.noteLabel ?? 'Full release note'}
      <span className="sr-only"> for {release.version ?? release.title}</span>
    </a>
  </>
}

export function BaseChangelog({ machine }: { machine: BaseMachineId }) {
  const [latest, ...earlier] = BASE_RELEASES[machine]
  return <section className="base-changelog" aria-labelledby="base-changelog-title">
    <h3 id="base-changelog-title" tabIndex={-1}>Changelog</h3>
    <article className="base-latest-release" aria-labelledby="base-latest-title">
      <header className="base-release-heading">
        <h4 id="base-latest-title">{latest.version && <span className="base-release-version">{latest.version}</span>} {latest.title}</h4>
        <ReleaseDate machine={machine} release={latest} />
      </header>
      <ReleaseChanges release={latest} />
    </article>
    <div className="base-release-history">
      {earlier.slice(0, 2).map(release => <ArchivedRelease key={release.note} machine={machine} release={release} />)}
      {earlier.length > 2 && <details className="base-reference">
        <summary>Older releases ({earlier.length - 2})</summary>
        <div>{earlier.slice(2).map(release => <ArchivedRelease key={release.note} machine={machine} release={release} />)}</div>
      </details>}
    </div>
  </section>
}
