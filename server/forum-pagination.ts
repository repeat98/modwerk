// A moderator's placeholder (hidden=1) still takes a place on the page. An erased post (hidden=2) does not.
export const POST_DELETED = 2
export const POSTS_PER_PAGE = 30
export const onThreadPage = (alias: 'p' | 'preceding') => `${alias}.hidden<${POST_DELETED}`

/** Zero-based page of a post in the same order used to read its thread. */
export function postPage(alias: 'p' | 'lp' | 'fu' = 'p') {
  return `(SELECT CAST(COUNT(*)/${POSTS_PER_PAGE} AS INTEGER) FROM forum_posts preceding
    WHERE preceding.thread_id=${alias}.thread_id AND ${onThreadPage('preceding')}
    AND (preceding.created_at,preceding.rowid)<(${alias}.created_at,${alias}.rowid))`
}
