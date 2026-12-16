import { EMAIL_FREQUENCY_CHOICES, type EmailFrequencyAnswer, type EmailFrequencyResponse, type EmailFrequencySurveyResults } from '../src/community/notification-contract'
import { needMember } from './auth'
import type { Database, User } from './platform'
import { HttpError, jsonBody, response } from './security'

export async function showEmailFrequencySurvey(db: Database, memberId: string) {
  return !!await db.prepare(`SELECT 1 FROM email_frequency_survey WHERE id=1 AND open=1
    AND NOT EXISTS (SELECT 1 FROM email_frequency_survey_responses WHERE user_id=?)`).bind(memberId).first()
}

export async function answerEmailFrequencySurvey(request: Request, db: Database, user: User | null) {
  const member = needMember(user)
  if (request.method !== 'POST') throw new HttpError(405, 'Use POST to answer or dismiss the survey.')
  const { answer } = await jsonBody(request)
  if (answer !== 'dismissed' && !EMAIL_FREQUENCY_CHOICES.some(choice => choice.value === answer)) {
    throw new HttpError(400, 'Choose an answer from the survey.')
  }
  // The first response wins across tabs, retries and devices. Check that the poll and account
  // are still active in the write itself so an already-open card cannot create a late response.
  const saved = await db.prepare(`INSERT INTO email_frequency_survey_responses(user_id,answer)
    SELECT id,? FROM users WHERE id=? AND suspended=0 AND email_verified=1 AND username IS NOT NULL
    AND EXISTS (SELECT 1 FROM email_frequency_survey WHERE id=1 AND open=1)
    ON CONFLICT(user_id) DO NOTHING RETURNING answer`).bind(answer, member.id).first<{ answer: EmailFrequencyResponse }>()
    ?? await db.prepare('SELECT answer FROM email_frequency_survey_responses WHERE user_id=?').bind(member.id).first<{ answer: EmailFrequencyResponse }>()
  return response({ answer: saved?.answer ?? null })
}

export async function adminEmailFrequencySurvey(request: Request, db: Database) {
  if (request.method === 'PATCH') {
    const { open } = await jsonBody(request)
    if (typeof open !== 'boolean') throw new HttpError(400, 'Choose whether the survey is open.')
    await db.prepare('UPDATE email_frequency_survey SET open=? WHERE id=1').bind(Number(open)).run()
  } else if (request.method !== 'GET') {
    throw new HttpError(405, 'Use GET to view results or PATCH to open or close the survey.')
  }
  const rows = (await db.prepare(`SELECT s.open,r.answer,COUNT(r.answer) AS count FROM email_frequency_survey s
    LEFT JOIN email_frequency_survey_responses r ON r.answer<>'dismissed'
    WHERE s.id=1 GROUP BY s.open,r.answer`).all<{ open: number; answer: EmailFrequencyAnswer | null; count: number }>()).results
  const results: EmailFrequencySurveyResults = { open: rows[0]?.open === 1, counts: { 'too-often': 0, 'about-right': 0, 'not-often-enough': 0 } }
  for (const row of rows) {
    if (row.answer) results.counts[row.answer] = row.count
  }
  return response(results)
}
