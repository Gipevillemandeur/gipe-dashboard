import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { frenchDate, surveyState, validateSubmission, type Question } from '@/lib/survey'

/*
 * QUESTIONNAIRE DES PARENTS — accès public (sans compte)
 *
 * GET  ?t=<lien>  → questions + classes (si le questionnaire est ouvert)
 * POST { t, answers, site } → enregistre une réponse
 *   (« site » est un piège à robots : un humain le laisse vide).
 */

const MAX_PER_HOUR = 15

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function validToken(value: unknown) {
  const token = String(value ?? '').trim()
  return /^[A-Za-z0-9_-]{8,64}$/.test(token) ? token : null
}

async function loadSurvey(token: string) {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('gipe_surveys')
    .select('id, school_year_id, title, intro, questions, status, starts_on, ends_on')
    .eq('public_token', token)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return { admin, survey: data as any }
}

async function loadClasses(admin: ReturnType<typeof createAdminClient>, yearId: string) {
  const { data, error } = await admin
    .from('classes')
    .select('id, name')
    .eq('school_year_id', yearId)
    .eq('active', true)

  if (error) throw new Error(error.message)

  // Seulement l'id et le nom : jamais les codes des classes.
  return ((data || []) as { id: string; name: string }[])
    .map((c) => ({ id: c.id, name: c.name }))
    .filter((c) => String(c.name).trim().toUpperCase() !== 'TEST')
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
}

export async function GET(request: Request) {
  const token = validToken(new URL(request.url).searchParams.get('t'))
  if (!token) return json({ error: 'Lien incomplet.' }, 400)

  try {
    const { admin, survey } = await loadSurvey(token)
    if (!survey) return json({ error: 'Ce questionnaire n’existe pas (ou plus).' }, 404)

    const state = surveyState(survey)
    if (state !== 'open') {
      return json({
        closed: true,
        title: survey.title,
        message:
          state === 'scheduled'
            ? `Ce questionnaire ouvrira le ${frenchDate(survey.starts_on)}.`
            : state === 'ended'
              ? `Ce questionnaire est terminé depuis le ${frenchDate(survey.ends_on)}. Merci de votre intérêt !`
              : 'Ce questionnaire est fermé pour le moment. Merci de votre intérêt !',
      })
    }

    return json({
      title: survey.title,
      intro: survey.intro || '',
      questions: survey.questions || [],
      classes: await loadClasses(admin, survey.school_year_id),
    })
  } catch (error) {
    console.error('Questionnaire public (lecture) :', error)
    return json({ error: 'Le questionnaire est momentanément indisponible. Réessayez un peu plus tard.' }, 500)
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { t?: unknown; answers?: unknown; site?: unknown } | null
  const token = validToken(body?.t)
  if (!token) return json({ error: 'Lien incomplet.' }, 400)

  // Piège à robots : on fait comme si tout allait bien.
  if (String(body?.site ?? '').trim()) return json({ ok: true })

  try {
    const { admin, survey } = await loadSurvey(token)
    if (!survey) return json({ error: 'Ce questionnaire n’existe pas (ou plus).' }, 404)
    if (surveyState(survey) !== 'open') {
      return json({ error: 'Ce questionnaire n’est pas ouvert en ce moment : votre réponse n’a pas pu être prise.' }, 409)
    }

    // Limite simple : pas plus de 15 réponses par heure depuis le même accès internet.
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'inconnu'
    const senderHash = createHash('sha256')
      .update(`${ip}|${survey.id}|${process.env.SUPABASE_SECRET_KEY || 'gipe'}`)
      .digest('hex')
      .slice(0, 32)

    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await admin
      .from('gipe_survey_responses')
      .select('id', { count: 'exact', head: true })
      .eq('sender_hash', senderHash)
      .gte('created_at', since)

    if ((count ?? 0) >= MAX_PER_HOUR) {
      return json({ error: 'Beaucoup de réponses envoyées depuis cet accès : réessayez dans une heure.' }, 429)
    }

    const classes = await loadClasses(admin, survey.school_year_id)
    const checked = validateSubmission((survey.questions || []) as Question[], body?.answers, classes)
    if ('error' in checked) return json({ error: checked.error }, 400)

    const { error } = await admin.from('gipe_survey_responses').insert({
      survey_id: survey.id,
      class_id: checked.classId,
      class_name: checked.className,
      student_name: checked.studentName,
      answers: checked.answers,
      sender_hash: senderHash,
    })

    if (error) throw new Error(error.message)

    return json({ ok: true })
  } catch (error) {
    console.error('Questionnaire public (réponse) :', error)
    return json({ error: 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un moment.' }, 500)
  }
}
