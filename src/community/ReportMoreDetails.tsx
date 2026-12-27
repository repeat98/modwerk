import type { ReactNode } from 'react'

/** Feedback reports already know the build; keep optional diagnostics out of the short initial form. The group draws the optional sections and the configuration as one list. */
export function ReportMoreDetails({ embedded, children }: { embedded: boolean; children: ReactNode }) {
  return <div className="issue-report-group">{embedded ? <details className="issue-report-more"><summary>More details <span>Optional</span></summary>{children}</details> : children}</div>
}
