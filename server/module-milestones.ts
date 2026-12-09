import type { Database, Statement } from './platform'
import { communityModule } from '../src/community/modules'
import { moduleDevelopers } from './bug-reports'
import { MILESTONE_METRICS, milestonesReached, type MilestoneMetric } from '../src/community/module-milestones'

type Count = { module_id: string; downloads: number; likes: number }

/**
 * Run hourly before the activity digests: a module that passed a download or bookmark threshold since the last run tells its
 * claimed maintainers once, in the bell, by push and in their next digest. Only the highest new threshold per metric is
 * announced, so a jump past several reads as one line. The first run ever records what is already reached silently, so
 * the deploy does not replay the library's history.
 */
export async function recordModuleMilestones(db: Database) {
  const baseline = !await db.prepare("SELECT 1 AS done FROM module_milestones WHERE metric='baseline'").first()
  const counts = (await db.prepare(`WITH ids AS (SELECT module_id FROM module_downloads UNION SELECT module_id FROM module_bookmarks)
    SELECT ids.module_id,COALESCE(d.downloads,0) AS downloads,(SELECT COUNT(*) FROM module_bookmarks b WHERE b.module_id=ids.module_id) AS likes
    FROM ids LEFT JOIN module_downloads d ON d.module_id=ids.module_id`).all<Count>()).results
  const recorded = new Set((await db.prepare("SELECT module_id,metric,threshold FROM module_milestones WHERE metric<>'baseline'").all<{ module_id: string; metric: string; threshold: number }>()).results
    .map(row => row.module_id + ':' + row.metric + ':' + row.threshold))
  let announced = 0
  for (const count of counts) {
    const module = communityModule(count.module_id)
    if (!module) continue
    const statements: Statement[] = []
    for (const metric of MILESTONE_METRICS) {
      const fresh = milestonesReached(metric, count[metric]).filter(threshold => !recorded.has(module.id + ':' + metric + ':' + threshold))
      if (!fresh.length) continue
      statements.push(...fresh.map(threshold => db.prepare('INSERT INTO module_milestones(module_id,metric,threshold) VALUES(?,?,?) ON CONFLICT DO NOTHING').bind(module.id, metric, threshold)))
      if (!baseline) { statements.push(notifyMilestone(db, module.id, metric, fresh[fresh.length - 1])); announced++ }
    }
    // Recording and announcing share a batch, so a retry after a failure neither repeats nor loses a milestone.
    if (statements.length) await db.batch(statements)
  }
  if (baseline) await db.prepare("INSERT INTO module_milestones(module_id,metric,threshold) VALUES('',?,0) ON CONFLICT DO NOTHING").bind('baseline').run()
  return { announced }
}

function notifyMilestone(db: Database, moduleId: string, metric: MilestoneMetric, threshold: number) {
  const { recipients, values } = moduleDevelopers(communityModule(moduleId)!, '')
  return db.prepare(`INSERT INTO notifications(id,user_id,kind,module_id,excerpt,delivery_id) SELECT lower(hex(randomblob(16))),user_id,'module_milestone',?,?,? FROM (${recipients}) WHERE 1 ON CONFLICT DO NOTHING`)
    .bind(moduleId, metric + ':' + threshold, 'milestone:' + moduleId + ':' + metric + ':' + threshold, ...values)
}
