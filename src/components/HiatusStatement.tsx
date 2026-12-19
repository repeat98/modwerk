import { HIATUS_TITLE, PAUSE_MESSAGE } from '../config/hiatus.ts'
import { HiatusLetter } from './HiatusLetter.tsx'
import { Icon } from './Icon.tsx'

/** The initial HTML and the interactive home page show the same statement and status. */
export function HiatusStatement({ firmwarePaused }: { firmwarePaused: boolean }) {
  return <article className={firmwarePaused ? 'hiatus-reading' : 'hiatus-reading hiatus-statement'}>
    <h1>{HIATUS_TITLE}</h1>
    {firmwarePaused ? <p className="hiatus-status">{PAUSE_MESSAGE}</p> :
      <p className="hiatus-badge">
        <strong className="hiatus-sticker">
          <Icon name="download" size={22} />
          Downloads enabled again
        </strong>
        <span>Minimal support until after the holidays.</span>
      </p>}
    <div className="hiatus-letter"><HiatusLetter /></div>
  </article>
}
