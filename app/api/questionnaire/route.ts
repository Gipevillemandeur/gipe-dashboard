import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireOfficePermission } from '@/lib/office-auth'
import { logActivity } from '@/lib/activity'
import {
  DEFAULT_INTRO,
  blankQuestions,
  checkDates,
  surveyState,
  buildSynthesis,
  defaultQuestions,
  normalizeQuestions,
  type Question,
} from '@/lib/survey'

/*
 * QUESTIONNAIRES (Scolarité → Questionnaire parents)
 *
 * GET                       → questionnaires de l'année + réponses par classe
 * GET ?id=…&classId=…       → réponses d'une classe + synthèse
 * POST { action: 'create', title }           → nouveau (questions du dernier, ou modèle)
 * PUT  { id, title?, intro?, questions? }    → modifier
 * PUT  { id, status: 'open' | 'closed' | 'draft' }
 * DELETE ?id=…              → supprimer un questionnaire et ses réponses
 * DELETE ?responseId=…      → supprimer une réponse (doublon, erreur…)
 */

type Admin = ReturnType<typeof createAdminClient>

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

async function guard(permission: 'schooling' | 'schooling_view') {
  try {
    await requireOfficePermission(permission)
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'AUTHENTICATION_REQUIRED') return fail('Non authentifié.', 401)
    return fail('Compte non autorisé.', 403)
  }
}

function sqlMissing(message: string) {
  return /gipe_survey|gipe_class_delegates/.test(message)
}

function handle(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : ''
  if (/starts_on|ends_on/.test(message)) return fail('Lance d’abord migration_questionnaire_v2.sql dans Supabase (dates du questionnaire).', 500)
  if (sqlMissing(message)) return fail('Lance d’abord migration_questionnaire_v1.sql dans Supabase.', 500)
  console.error(fallback, error)
  return fail(message || fallback, 500)
}

async function activeYear(admin: Admin) {
  const { data, error } = await admin.from('school_years').select('id, label').eq('is_active', true).maybeSingle()
  if (error) throw new Error(error.message)
  return data as { id: string; label: string } | null
}

async function yearClasses(admin: Admin, yearId: string) {
  const { data, error } = await admin.from('classes').select('id, name').eq('school_year_id', yearId).eq('active', true)
  if (error) throw new Error(error.message)
  return ((data || []) as { id: string; name: string }[])
    .filter((c) => String(c.name).trim().toUpperCase() !== 'TEST')
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
}

function newToken() {
  return randomBytes(12).toString('base64url')
}

export async function GET(request: Request) {
  const denied = await guard('schooling_view')
  if (denied) return denied

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return NextResponse.json({ schoolYear: null, surveys: [], classes: [] })

    const url = new URL(request.url)
    const id = url.searchParams.get('id')
    const classId = url.searchParams.get('classId')

    /*
     * Bilan général : pour chaque question à choix, les pourcentages
     * de tout le collège, puis classe par classe (sans aucun nom d'élève).
     */
    if (id && url.searchParams.get('bilan')) {
      const [{ data: survey, error: surveyError }, { data: rows, error: rowsError }, classes] = await Promise.all([
        admin.from('gipe_surveys').select('id, title, questions').eq('id', id).eq('school_year_id', year.id).maybeSingle(),
        admin.from('gipe_survey_responses').select('class_id, answers, created_at').eq('survey_id', id),
        yearClasses(admin, year.id),
      ])
      if (surveyError || rowsError) throw new Error(surveyError?.message || rowsError?.message)
      if (!survey) return fail('Questionnaire introuvable.', 404)

      // Toutes les questions à choix, même celles qui ne vont pas dans l'e-mail (ex. « adhérent ? »).
      const choiceQuestions = (((survey as any).questions || []) as Question[])
        .filter((q) => q.type === 'single')
        .map((q) => ({ ...q, summary: true }))
      const all = ((rows || []) as any[]).map((r) => ({ studentName: null, answers: r.answers || {}, createdAt: r.created_at, classId: r.class_id }))

      return NextResponse.json({
        count: all.length,
        overall: buildSynthesis(choiceQuestions, all).choices,
        classes: classes
          .map((c) => {
            const mine = all.filter((r) => r.classId === c.id)
            return { id: c.id, name: c.name, count: mine.length, choices: buildSynthesis(choiceQuestions, mine).choices }
          })
          .filter((c) => c.count > 0),
      })
    }

    /* Réponses d'une classe + synthèse */
    if (id && classId) {
      // classId = 'all' → toutes les réponses (export tableur)
      let query = admin
        .from('gipe_survey_responses')
        .select('id, class_name, student_name, answers, created_at')
        .eq('survey_id', id)
      if (classId !== 'all') query = query.eq('class_id', classId)

      const [{ data: survey, error: surveyError }, { data: rows, error: rowsError }] = await Promise.all([
        admin.from('gipe_surveys').select('id, title, questions').eq('id', id).eq('school_year_id', year.id).maybeSingle(),
        query.order('created_at', { ascending: true }),
      ])
      if (surveyError || rowsError) throw new Error(surveyError?.message || rowsError?.message)
      if (!survey) return fail('Questionnaire introuvable.', 404)

      const responses = ((rows || []) as any[]).map((r) => ({
        id: r.id,
        className: r.class_name,
        studentName: r.student_name,
        answers: r.answers || {},
        createdAt: r.created_at,
      }))

      return NextResponse.json({
        responses,
        synthesis: buildSynthesis((survey as any).questions as Question[], responses),
      })
    }

    const [{ data: surveys, error }, classes] = await Promise.all([
      admin
        .from('gipe_surveys')
        .select('id, title, intro, questions, status, starts_on, ends_on, public_token, created_at, updated_at')
        .eq('school_year_id', year.id)
        .order('created_at', { ascending: false }),
      yearClasses(admin, year.id),
    ])
    if (error) throw new Error(error.message)

    const ids = ((surveys || []) as any[]).map((s) => s.id)
    const counts = new Map<string, Map<string, number>>()
    const sentTo = new Map<string, Set<string>>()

    if (ids.length > 0) {
      // Classes déjà envoyées aux parents du conseil (pour savoir quand supprimer).
      const { data: sends, error: sendsError } = await admin
        .from('gipe_survey_sends')
        .select('survey_id, class_id')
        .in('survey_id', ids)
      if (sendsError) throw new Error(sendsError.message)
      for (const row of (sends || []) as any[]) {
        const set = sentTo.get(row.survey_id) || new Set<string>()
        set.add(row.class_id)
        sentTo.set(row.survey_id, set)
      }

      const { data: responses, error: responsesError } = await admin
        .from('gipe_survey_responses')
        .select('survey_id, class_id')
        .in('survey_id', ids)
      if (responsesError) throw new Error(responsesError.message)

      for (const row of (responses || []) as any[]) {
        const bySurvey = counts.get(row.survey_id) || new Map<string, number>()
        bySurvey.set(row.class_id || '', (bySurvey.get(row.class_id || '') || 0) + 1)
        counts.set(row.survey_id, bySurvey)
      }
    }

    return NextResponse.json({
      schoolYear: year.label,
      classes,
      surveys: ((surveys || []) as any[]).map((s) => {
        const bySurvey = counts.get(s.id) || new Map()
        return {
          id: s.id,
          title: s.title,
          intro: s.intro || '',
          questions: s.questions || [],
          status: s.status,
          state: surveyState(s),
          startsOn: s.starts_on || null,
          endsOn: s.ends_on || null,
          sentClasses: [...(sentTo.get(s.id) || [])],
          token: s.public_token,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
          total: [...bySurvey.values()].reduce((sum: number, n: number) => sum + n, 0),
          byClass: Object.fromEntries(bySurvey),
        }
      }),
    })
  } catch (error) {
    return handle(error, 'Impossible de lire les questionnaires.')
  }
}

export async function POST(request: Request) {
  const denied = await guard('schooling')
  if (denied) return denied

  const body = (await request.json().catch(() => null)) as { action?: string; title?: string; startsOn?: unknown; endsOn?: unknown; from?: unknown } | null
  if (body?.action !== 'create') return fail('Action inconnue.')

  const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  if (!title) return fail('Donne un titre au questionnaire (par exemple « Préparation conseil – 2e trimestre »).')

  const dates = checkDates(body.startsOn, body.endsOn)
  if ('error' in dates) return fail(dates.error)

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return fail('Aucune année scolaire active.', 409)

    /*
     * Point de départ :
     *  'template' (défaut) → modèle « Préparation conseil de classe »
     *  'blank'             → questionnaire vierge
     *  <id>                → copie d'un questionnaire (questions seulement, JAMAIS les réponses)
     */
    const from = String(body.from || 'template')
    let intro = DEFAULT_INTRO
    let questions: Question[] = defaultQuestions()

    if (from === 'blank') {
      intro = ''
      questions = blankQuestions()
    } else if (from !== 'template') {
      const { data: source, error: sourceError } = await admin
        .from('gipe_surveys')
        .select('intro, questions')
        .eq('id', from)
        .maybeSingle()
      if (sourceError) throw new Error(sourceError.message)
      if (!source) return fail('Le questionnaire à copier n’existe plus.', 404)
      intro = (source as any).intro || ''
      questions = Array.isArray((source as any).questions) ? (source as any).questions : defaultQuestions()
    }

    const { data, error } = await admin
      .from('gipe_surveys')
      .insert({
        school_year_id: year.id,
        title,
        intro,
        questions,
        status: 'draft',
        starts_on: dates.startsOn || null,
        ends_on: dates.endsOn || null,
        public_token: newToken(),
      })
      .select('id')
      .single()

    if (error) throw new Error(error.message)

    await logActivity('Scolarité', `a créé le questionnaire « ${title} »`)
    return NextResponse.json({ ok: true, id: (data as any).id }, { status: 201 })
  } catch (error) {
    return handle(error, 'Impossible de créer le questionnaire.')
  }
}

export async function PUT(request: Request) {
  const denied = await guard('schooling')
  if (denied) return denied

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const id = String(body?.id || '')
  if (!id) return fail('Questionnaire manquant.')

  try {
    const admin = createAdminClient()
    const { data: survey, error: readError } = await admin
      .from('gipe_surveys')
      .select('id, title, status, starts_on, ends_on')
      .eq('id', id)
      .maybeSingle()
    if (readError) throw new Error(readError.message)
    if (!survey) return fail('Questionnaire introuvable.', 404)

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() }

    if (body?.startsOn !== undefined || body?.endsOn !== undefined) {
      const dates = checkDates(
        body?.startsOn !== undefined ? body.startsOn : (survey as any).starts_on,
        body?.endsOn !== undefined ? body.endsOn : (survey as any).ends_on
      )
      if ('error' in dates) return fail(dates.error)
      update.starts_on = dates.startsOn ?? null
      update.ends_on = dates.endsOn ?? null
    }

    if (body?.status !== undefined) {
      const status = String(body.status)
      if (!['draft', 'open', 'closed'].includes(status)) return fail('État inconnu.')
      update.status = status
    }

    if (body?.title !== undefined) {
      const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 160)
      if (!title) return fail('Le titre est vide.')
      update.title = title
    }

    if (body?.intro !== undefined) {
      update.intro = String(body.intro || '').replace(/\r\n/g, '\n').trim().slice(0, 6000)
    }

    if (body?.questions !== undefined) {
      const checked = normalizeQuestions(body.questions)
      if ('error' in checked) return fail(checked.error)
      update.questions = checked.questions
    }

    const { error } = await admin.from('gipe_surveys').update(update).eq('id', id)
    if (error) throw new Error(error.message)

    if (update.status && update.status !== (survey as any).status) {
      const label = update.status === 'open' ? 'ouvert' : update.status === 'closed' ? 'fermé' : 'remis en brouillon'
      await logActivity('Scolarité', `a ${label} le questionnaire « ${(update.title as string) || (survey as any).title} »`)
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    return handle(error, 'Impossible d’enregistrer le questionnaire.')
  }
}

export async function DELETE(request: Request) {
  const denied = await guard('schooling')
  if (denied) return denied

  const url = new URL(request.url)
  const id = url.searchParams.get('id')
  const responseId = url.searchParams.get('responseId')

  try {
    const admin = createAdminClient()

    if (responseId) {
      const { error } = await admin.from('gipe_survey_responses').delete().eq('id', responseId)
      if (error) throw new Error(error.message)
      return NextResponse.json({ ok: true })
    }

    if (!id) return fail('Questionnaire manquant.')

    const { data: survey } = await admin.from('gipe_surveys').select('title').eq('id', id).maybeSingle()
    const { error } = await admin.from('gipe_surveys').delete().eq('id', id)
    if (error) throw new Error(error.message)

    await logActivity('Scolarité', `a supprimé le questionnaire « ${(survey as any)?.title || ''} » et ses réponses`)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return handle(error, 'Suppression impossible.')
  }
}
