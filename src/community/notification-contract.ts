// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
export type NotificationKind = 'reply' | 'mention' | 'bug_report' | 'post_like' | 'module_comment' | 'module_rating' | 'module_like' | 'module_update' | 'message' | 'request_status' | 'module_milestone' | GithubIssueKind
/** Replies on a report the recipient owns or joined, and status changes on their own reports. */
export type GithubIssueKind = 'issue_comment' | 'issue_resolved' | 'issue_closed' | 'issue_reopened'
/** One bell entry. For `request_status` the excerpt is the request's new status; for `module_milestone` it is `<metric>:<threshold>`.
 * Content fields come from public posts, comments and GitHub issues; the entry itself is private to its recipient.
 * `github_actor` and `url` are the GitHub login and issue link for GitHub activity. `post_page` is the thread page that holds `post_id`.
 * `issueReporter` is false for a maintainer or public participant; `issuePublic` distinguishes the public conversation from private maintainer activity. */
export type NotificationItem = { id: string; kind: NotificationKind; seen: boolean; created_at: string; thread_id: string | null; post_id: string | null; post_page?: number | null; module_id: string | null; module_version?: string | null; actor: string | null; actorOfficial: boolean; actorAvatar?: string | null; title: string | null; excerpt: string | null; rating: number | null; issue_id: string | null; issue_scope?: 'module' | 'configuration' | null; issueReporter?: boolean; issuePublic?: boolean; github_actor: string | null; url: string | null }
export type AnnouncementVisibility = 'public' | 'signed-in'
/** Shared display contract. The bell lists private activity and signed-in announcements; public announcements have a separate floating card. Announcements are never mailed. */
export type BellItem = Omit<NotificationItem, 'kind'> & { kind: NotificationKind | 'announcement' }
export type NotificationPreferences = { emailEnabled: boolean; frequency: 'hours' | 'daily'; replies: boolean; likes: boolean; modules: boolean; bugs: boolean; updates: boolean; messages: boolean; emailAvailable: boolean }
/** Which email setting covers each kind; likes on posts have their own switch. A single module bookmark (`module_like`)
 * stays in the bell and is never mailed: maintainers hear by email when the bookmarks reach a milestone (owner, 9 December 2026). */
export const EMAIL_SETTING: Record<NotificationKind, 'replies' | 'likes' | 'modules' | 'bugs' | 'updates' | 'messages' | null> = { reply: 'replies', mention: 'replies', post_like: 'likes', module_comment: 'modules', module_rating: 'modules', module_like: null, bug_report: 'bugs', issue_comment: 'bugs', issue_resolved: 'bugs', issue_closed: 'bugs', issue_reopened: 'bugs', module_update: 'updates', message: 'messages', request_status: 'replies', module_milestone: 'modules' }
/** Digest spacing per frequency; the hourly job sends when the member's last digest is older than this. */
export const DIGEST_HOURS = { hours: 6, daily: 24 } as const

export const EMAIL_FREQUENCY_CHOICES = [
  { value: 'too-often', label: 'Too often' },
  { value: 'about-right', label: 'About right' },
  { value: 'not-often-enough', label: 'Not often enough' },
] as const
export type EmailFrequencyAnswer = typeof EMAIL_FREQUENCY_CHOICES[number]['value']
export type EmailFrequencyResponse = EmailFrequencyAnswer | 'dismissed'
export type EmailFrequencySurveyResults = {
  open: boolean
  counts: Record<EmailFrequencyAnswer, number>
}
