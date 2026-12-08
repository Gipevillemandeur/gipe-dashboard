import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOfficeAccess, type OfficeAccess } from '@/lib/office-auth'
import { logActivity } from '@/lib/activity'
import { DAILY_LIMIT, EMAIL_PATTERN, REPLY_TO, isEmailConfigured, quotaDayStart, sendBatch } from '@/lib/email'
import { buildSynthesis, councilLabel, surveyState, type Question } from '@/lib/survey'
import { DEFAULT_COLLEGE_MESSAGE, collegeEmail, conseilEmail } from '@/lib/survey-email'

/*
 * PARENTS QUI VONT AUX CONSEILS DE CLASSE (Gérer les classes)
 *
 * GET  → classes + codes, parents délégués, volontaires de chaque classe,
 *        questionnaires (réponses par classe), dernier envoi, quota du jour
 * PUT  { classId, delegates: [{ position, name, email, phone, adherentId }] }
 * POST { action: 'send', classIds: [...], surveyId }
 *        → envoie à chaque parent délégué : code + lien + remarques des parents
 * POST { action: 'college', to: [...], subject, message, includeContacts, copy }
 *        → envoie au collège la liste des parents qui vont à chaque conseil
 */

const COLLEGE_KEY = 'college_recipients'

// Adresses du collège mémorisées (table privée, migration v3). null si la table n'existe pas encore.
async function loadCollege(admin: Admin) {
  const { data, error } = await admin.from('gipe_private_settings').select('value, updated_at').eq('key', COLLEGE_KEY).maybeSingle()
  if (error) return null
  const value = ((data as any)?.value || {}) as { to?: string[]; lastSentAt?: string; includeContacts?: boolean }
  return {
    to: Array.isArray(value.to) ? value.to : [],
    lastSentAt: value.lastSentAt || null,
    includeContacts: Boolean(value.includeContacts),
  }
}

type Admin = ReturnType<typeof createAdminClient>

const APP_URL = process.env.CONSEIL_APP_URL || 'https://gipevillemandeur.github.io/appconseils/'

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

// Gérer les classes (configuration) OU Scolarité.
async function guard(write: boolean): Promise<OfficeAccess | NextResponse> {
  const access = await getOfficeAccess()
  if (!access.authenticated) return fail('Non authentifié.', 401)
  const wanted = write ? ['configuration', 'schooling'] : ['configuration', 'configuration_view', 'schooling', 'schooling_view']
  if (!access.authorized || !wanted.some((p) => access.permissions.includes(p))) return fail('Compte non autorisé.', 403)
  return access
}

function handle(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : ''
  if (/starts_on|ends_on/.test(message)) return fail('Lance d’abord migration_questionnaire_v2.sql dans Supabase.', 500)
  if (/gipe_survey|gipe_class_delegates|recipient_count/.test(message)) {
    return fail('Lance d’abord migration_questionnaire_v1.sql dans Supabase.', 500)
  }
  console.error(fallback, error)
  return fail(message || fallback, 500)
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

async function activeYear(admin: Admin) {
  const { data, error } = await admin.from('school_years').select('id, label').eq('is_active', true).maybeSingle()
  if (error) throw new Error(error.message)
  return data as { id: string; label: string } | null
}

async function loadClasses(admin: Admin, yearId: string) {
  const { data, error } = await admin
    .from('classes')
    .select('id, name, access_code')
    .eq('school_year_id', yearId)
    .eq('active', true)
  if (error) throw new Error(error.message)
  return ((data || []) as { id: string; name: string; access_code: string | null }[])
    .filter((c) => String(c.name).trim().toUpperCase() !== 'TEST')
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
}

async function loadDelegates(admin: Admin, classIds: string[]) {
  if (classIds.length === 0) return []
  const { data, error } = await admin
    .from('gipe_class_delegates')
    .select('class_id, position, name, email, phone, adherent_id')
    .in('class_id', classIds)
    .order('position')
  if (error) throw new Error(error.message)
  return (data || []) as {
    class_id: string
    position: number
    name: string
    email: string | null
    phone: string | null
    adherent_id: string | null
  }[]
}

// Date et heure du conseil de chaque classe (migration v3). Table absente → rien.
async function loadCouncils(admin: Admin, classIds: string[]) {
  const map = new Map<string, { date: string | null; time: string | null }>()
  if (classIds.length === 0) return { map, ready: true }
  const { data, error } = await admin
    .from('gipe_class_councils')
    .select('class_id, council_date, council_time')
    .in('class_id', classIds)
  if (error) return { map, ready: false }
  for (const row of (data || []) as any[]) {
    map.set(row.class_id, { date: row.council_date || null, time: row.council_time ? String(row.council_time).slice(0, 5) : null })
  }
  return { map, ready: true }
}

function labelOf(councils: Map<string, { date: string | null; time: string | null }>, classId: string) {
  const c = councils.get(classId)
  return c ? councilLabel(c.date, c.time) || null : null
}

async function sentToday(admin: Admin) {
  const since = quotaDayStart()
  const [{ count, error }, { data: sends, error: sendsError }] = await Promise.all([
    admin.from('gipe_email_recipients').select('message_id', { count: 'exact', head: true }).gte('sent_at', since),
    admin.from('gipe_survey_sends').select('recipient_count').gte('sent_at', since),
  ])
  if (error) throw new Error(error.message)
  if (sendsError) throw new Error(sendsError.message)
  return (count || 0) + ((sends || []) as any[]).reduce((sum, row) => sum + (Number(row.recipient_count) || 0), 0)
}

export async function GET() {
  const access = await guard(false)
  if (access instanceof NextResponse) return access

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return NextResponse.json({ schoolYear: null, classes: [], surveys: [] })

    const classes = await loadClasses(admin, year.id)
    const classIds = classes.map((c) => c.id)

    const [delegates, membershipsResult, surveysResult, sendsResult, today] = await Promise.all([
      loadDelegates(admin, classIds),
      admin
        .from('gipe_memberships')
        .select(`
          council_participation,
          gipe_adherents ( id, first_name, last_name, email, phone ),
          gipe_membership_children ( class_id )
        `)
        .eq('school_year_id', year.id)
        .neq('council_participation', 'no'),
      admin
        .from('gipe_surveys')
        .select('id, title, status, starts_on, ends_on, created_at')
        .eq('school_year_id', year.id)
        .order('created_at', { ascending: false }),
      classIds.length
        ? admin
            .from('gipe_survey_sends')
            .select('class_id, recipients, responses, sent_at, sent_by')
            .in('class_id', classIds)
            .order('sent_at', { ascending: false })
        : Promise.resolve({ data: [], error: null } as any),
      sentToday(admin),
    ])
    const college = await loadCollege(admin)
    const councils = await loadCouncils(admin, classIds)

    if (membershipsResult.error) throw new Error(membershipsResult.error.message)
    if (surveysResult.error) throw new Error(surveysResult.error.message)
    if (sendsResult.error) throw new Error(sendsResult.error.message)

    // Volontaires « conseils de classe » : par classe de leurs enfants, ou toutes les classes.
    const volunteers = ((membershipsResult.data || []) as any[])
      .map((m) => {
        const adherent = one<any>(m.gipe_adherents) || {}
        return {
          adherentId: adherent.id as string,
          name: `${adherent.first_name || ''} ${adherent.last_name || ''}`.replace(/\s+/g, ' ').trim(),
          email: adherent.email || '',
          phone: adherent.phone || '',
          allClasses: m.council_participation === 'all_classes',
          classIds: ((m.gipe_membership_children || []) as any[]).map((link) => link.class_id).filter(Boolean) as string[],
        }
      })
      .filter((v) => v.adherentId && v.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))

    // Réponses par classe pour chaque questionnaire.
    const surveys = (surveysResult.data || []) as any[]
    const counts = new Map<string, Record<string, number>>()
    if (surveys.length) {
      const { data: responses, error } = await admin
        .from('gipe_survey_responses')
        .select('survey_id, class_id')
        .in('survey_id', surveys.map((s) => s.id))
      if (error) throw new Error(error.message)
      for (const row of (responses || []) as any[]) {
        const bySurvey = counts.get(row.survey_id) || {}
        bySurvey[row.class_id] = (bySurvey[row.class_id] || 0) + 1
        counts.set(row.survey_id, bySurvey)
      }
    }

    const lastSend = new Map<string, any>()
    for (const send of (sendsResult.data || []) as any[]) {
      if (!lastSend.has(send.class_id)) lastSend.set(send.class_id, send)
    }

    return NextResponse.json({
      schoolYear: year.label,
      appUrl: APP_URL,
      emailReady: isEmailConfigured(),
      councilsReady: councils.ready,
      college: college
        ? { ...college, ready: true, defaultMessage: DEFAULT_COLLEGE_MESSAGE }
        : { to: [], lastSentAt: null, includeContacts: false, ready: false, defaultMessage: DEFAULT_COLLEGE_MESSAGE },
      quota: { limit: DAILY_LIMIT, remaining: Math.max(0, DAILY_LIMIT - today) },
      surveys: surveys.map((s) => ({ id: s.id, title: s.title, status: surveyState(s), byClass: counts.get(s.id) || {} })),
      classes: classes.map((c) => {
        const send = lastSend.get(c.id)
        return {
          id: c.id,
          name: c.name,
          hasCode: Boolean(String(c.access_code || '').trim()),
          council: councils.map.get(c.id) || { date: null, time: null },
          delegates: delegates
            .filter((d) => d.class_id === c.id)
            .map((d) => ({
              position: d.position,
              name: d.name,
              email: d.email || '',
              phone: d.phone || '',
              adherentId: d.adherent_id,
            })),
          volunteers: volunteers
            .filter((v) => v.allClasses || v.classIds.includes(c.id))
            .map(({ classIds: _ignored, ...v }) => v),
          lastSend: send ? { at: send.sent_at, to: send.recipients, responses: send.responses, by: send.sent_by } : null,
        }
      }),
    })
  } catch (error) {
    return handle(error, 'Impossible de lire les parents délégués.')
  }
}

export async function PUT(request: Request) {
  const access = await guard(true)
  if (access instanceof NextResponse) return access

  const body = (await request.json().catch(() => null)) as {
    classId?: string
    delegates?: unknown
    councilDate?: unknown
    councilTime?: unknown
  } | null
  const classId = String(body?.classId || '')
  if (!classId) return fail('Classe manquante.')
  if (!Array.isArray(body?.delegates)) return fail('Liste des parents manquante.')

  const rows: { class_id: string; position: number; name: string; email: string | null; phone: string | null; adherent_id: string | null; updated_at: string }[] = []

  for (const raw of body!.delegates as any[]) {
    const position = Number(raw?.position)
    if (position !== 1 && position !== 2) continue
    const name = String(raw?.name || '').replace(/\s+/g, ' ').trim().slice(0, 120)
    const email = String(raw?.email || '').trim().toLowerCase().slice(0, 200)
    const phone = String(raw?.phone || '').replace(/\s+/g, ' ').trim().slice(0, 30)
    if (!name && !email && !phone) continue
    if (!name) return fail(`Parent ${position} : indique son nom.`)
    if (email && !EMAIL_PATTERN.test(email)) return fail(`Parent ${position} : l’adresse e-mail n’est pas valable.`)
    rows.push({
      class_id: classId,
      position,
      name,
      email: email || null,
      phone: phone || null,
      adherent_id: raw?.adherentId ? String(raw.adherentId) : null,
      updated_at: new Date().toISOString(),
    })
  }

  // Date et heure du conseil (facultatives)
  const councilDate = String(body?.councilDate ?? '').trim()
  const councilTime = String(body?.councilTime ?? '').trim()
  if (councilDate && (!/^\d{4}-\d{2}-\d{2}$/.test(councilDate) || Number.isNaN(Date.parse(councilDate)))) {
    return fail('Date du conseil non valable.')
  }
  if (councilTime && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(councilTime)) return fail('Heure du conseil non valable.')
  if (councilTime && !councilDate) return fail('Indique aussi la date du conseil.')

  try {
    const admin = createAdminClient()
    const { data: cls } = await admin.from('classes').select('name').eq('id', classId).maybeSingle()
    if (!cls) return fail('Classe introuvable.', 404)

    if (body?.councilDate !== undefined || body?.councilTime !== undefined) {
      const { error: councilError } = councilDate
        ? await admin.from('gipe_class_councils').upsert({
            class_id: classId,
            council_date: councilDate,
            council_time: councilTime || null,
            updated_at: new Date().toISOString(),
          })
        : await admin.from('gipe_class_councils').delete().eq('class_id', classId)
      if (councilError) {
        if (/gipe_class_councils/.test(councilError.message)) {
          return fail('Lance d’abord migration_questionnaire_v3.sql dans Supabase (date des conseils).', 500)
        }
        throw new Error(councilError.message)
      }
    }

    const { error: deleteError } = await admin.from('gipe_class_delegates').delete().eq('class_id', classId)
    if (deleteError) throw new Error(deleteError.message)

    if (rows.length) {
      const { error } = await admin.from('gipe_class_delegates').insert(rows)
      if (error) throw new Error(error.message)
    }

    await logActivity(
      'Classes',
      rows.length
        ? `a enregistré les parents du conseil de ${(cls as any).name} (${rows.map((r) => r.name).join(', ')})`
        : `a retiré les parents du conseil de ${(cls as any).name}`,
      access
    )
    return NextResponse.json({ ok: true })
  } catch (error) {
    return handle(error, 'Impossible d’enregistrer les parents.')
  }
}

export async function POST(request: Request) {
  const access = await guard(true)
  if (access instanceof NextResponse) return access

  const body = (await request.json().catch(() => null)) as {
    action?: string
    classIds?: unknown
    surveyId?: unknown
    to?: unknown
    subject?: unknown
    message?: unknown
    includeContacts?: unknown
    copy?: unknown
  } | null
  if (body?.action === 'college') return sendToCollege(body, access)
  if (body?.action !== 'send') return fail('Action inconnue.')

  const wanted = Array.isArray(body.classIds) ? body.classIds.map(String).filter(Boolean) : []
  if (wanted.length === 0) return fail('Choisis au moins une classe.')
  if (!isEmailConfigured()) return fail('L’envoi d’e-mails n’est pas encore configuré (clé Resend dans Vercel).', 409)

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return fail('Aucune année scolaire active.', 409)

    const classes = (await loadClasses(admin, year.id)).filter((c) => wanted.includes(c.id))
    const delegates = await loadDelegates(admin, classes.map((c) => c.id))
    const councils = (await loadCouncils(admin, classes.map((c) => c.id))).map

    let survey: { id: string; title: string; questions: Question[] } | null = null
    const surveyId = String(body.surveyId || '')
    if (surveyId) {
      const { data, error } = await admin
        .from('gipe_surveys')
        .select('id, title, questions')
        .eq('id', surveyId)
        .eq('school_year_id', year.id)
        .maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return fail('Questionnaire introuvable.', 404)
      survey = data as any
    }

    // Résultats de tout le collège (toutes les classes), pour comparer.
    let college = null
    if (survey) {
      const { data: allRows, error } = await admin
        .from('gipe_survey_responses')
        .select('student_name, answers, created_at')
        .eq('survey_id', survey.id)
      if (error) throw new Error(error.message)
      college = buildSynthesis(
        survey.questions || [],
        ((allRows || []) as any[]).map((r) => ({ studentName: null, answers: r.answers || {}, createdAt: r.created_at }))
      )
    }

    // Préparation des e-mails, classe par classe.
    type Planned = { classId: string; className: string; to: string[]; responses: number; emails: { to: string; subject: string; html: string; text: string }[] }
    const planned: Planned[] = []
    const skipped: { className: string; reason: string }[] = []

    for (const cls of classes) {
      const recipients = delegates.filter((d) => d.class_id === cls.id && d.email && EMAIL_PATTERN.test(d.email))
      if (recipients.length === 0) {
        skipped.push({ className: cls.name, reason: 'aucun parent avec e-mail' })
        continue
      }

      let synthesis = null
      if (survey) {
        const { data: rows, error } = await admin
          .from('gipe_survey_responses')
          .select('student_name, answers, created_at')
          .eq('survey_id', survey.id)
          .eq('class_id', cls.id)
          .order('created_at', { ascending: true })
        if (error) throw new Error(error.message)
        synthesis = buildSynthesis(
          survey.questions || [],
          ((rows || []) as any[]).map((r) => ({ studentName: r.student_name, answers: r.answers || {}, createdAt: r.created_at }))
        )
      }

      planned.push({
        classId: cls.id,
        className: cls.name,
        to: recipients.map((d) => d.email!),
        responses: synthesis?.count || 0,
        emails: recipients.map((d) => ({
          to: d.email!,
          ...conseilEmail({
            firstName: d.name,
            className: cls.name,
            surveyTitle: survey?.title || null,
            code: String(cls.access_code || '').trim() || null,
            appUrl: APP_URL,
            synthesis,
            college,
            council: labelOf(councils, cls.id),
            schoolYear: year.label,
          }),
        })),
      })
    }

    const needed = planned.reduce((sum, p) => sum + p.emails.length, 0)
    if (needed === 0) {
      return fail('Aucun e-mail à envoyer : ajoute l’adresse e-mail des parents qui vont au conseil.')
    }

    const remaining = Math.max(0, DAILY_LIMIT - (await sentToday(admin)))
    if (needed > remaining) {
      return fail(`Il faudrait ${needed} e-mails, mais il n’en reste que ${remaining} pour aujourd’hui (limite ${DAILY_LIMIT} par jour). Envoie moins de classes à la fois, ou réessaie demain.`, 429)
    }

    const results = await sendBatch(planned.flatMap((p) => p.emails))

    const sent: { className: string; to: string[] }[] = []
    const failed: { className: string; to: string; error: string }[] = []
    let index = 0

    for (const plan of planned) {
      const ok: string[] = []
      for (const email of plan.emails) {
        const error = results[index++]
        if (error) failed.push({ className: plan.className, to: email.to, error })
        else ok.push(email.to)
      }
      if (ok.length === 0) continue

      sent.push({ className: plan.className, to: ok })
      const { error } = await admin.from('gipe_survey_sends').insert({
        survey_id: survey?.id || null,
        class_id: plan.classId,
        recipients: ok.join(', '),
        recipient_count: ok.length,
        responses: plan.responses,
        sent_by: access.positionName || access.email || null,
      })
      if (error) console.error('Envoi conseil (historique) :', error)
    }

    if (sent.length) {
      await logActivity(
        'Classes',
        `a envoyé code et remarques aux parents du conseil : ${sent.map((s) => s.className).join(', ')}`,
        access
      )
    }

    return NextResponse.json({ ok: failed.length === 0, sent, failed, skipped })
  } catch (error) {
    return handle(error, 'Envoi impossible.')
  }
}

/* ------------------------------------------------------------------ */
/* Liste des parents aux conseils → collège                            */
/* ------------------------------------------------------------------ */

async function sendToCollege(body: Record<string, unknown>, access: OfficeAccess) {
  const to = [...new Set((Array.isArray(body.to) ? body.to : []).map((v) => String(v || '').trim().toLowerCase()).filter(Boolean))]
  if (to.length === 0) return fail('Indique au moins une adresse e-mail du collège.')
  if (to.length > 5) return fail('5 adresses au maximum.')
  const bad = to.find((email) => !EMAIL_PATTERN.test(email))
  if (bad) return fail(`Adresse non valable : ${bad}`)

  const subject = String(body.subject || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!subject) return fail('L’objet est vide.')
  const message = String(body.message || '').replace(/\r\n/g, '\n').trim().slice(0, 4000)
  const includeContacts = Boolean(body.includeContacts)
  const copy = body.copy !== false

  if (!isEmailConfigured()) return fail('L’envoi d’e-mails n’est pas encore configuré (clé Resend dans Vercel).', 409)

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return fail('Aucune année scolaire active.', 409)

    const classes = await loadClasses(admin, year.id)
    const delegates = await loadDelegates(admin, classes.map((c) => c.id))
    const councils = (await loadCouncils(admin, classes.map((c) => c.id))).map
    const rows = classes.map((c) => ({
      className: c.name,
      council: labelOf(councils, c.id),
      parents: delegates
        .filter((d) => d.class_id === c.id)
        .map((d) => ({ name: d.name, email: d.email, phone: d.phone })),
    }))

    if (!rows.some((r) => r.parents.length)) {
      return fail('Aucun parent n’est encore noté pour les conseils : ajoute-les d’abord.')
    }

    const recipients = copy && !to.includes(REPLY_TO) ? [...to, REPLY_TO] : to
    const remaining = Math.max(0, DAILY_LIMIT - (await sentToday(admin)))
    if (recipients.length > remaining) {
      return fail(`Il ne reste que ${remaining} e-mail(s) pour aujourd’hui (limite ${DAILY_LIMIT} par jour). Réessaie demain.`, 429)
    }

    const email = collegeEmail({ subject, message, rows, includeContacts, schoolYear: year.label })
    const results = await sendBatch(recipients.map((address) => ({ to: address, ...email })))

    const failed = recipients
      .map((address, i) => ({ to: address, error: results[i] }))
      .filter((r): r is { to: string; error: string } => Boolean(r.error))
    const sent = recipients.filter((_, i) => !results[i])

    if (sent.length) {
      // On compte ces e-mails dans le quota du jour et on mémorise les adresses du collège.
      await admin.from('gipe_survey_sends').insert({
        survey_id: null,
        class_id: null,
        recipients: sent.join(', '),
        recipient_count: sent.length,
        responses: 0,
        sent_by: access.positionName || access.email || null,
      })
      const { error: saveError } = await admin.from('gipe_private_settings').upsert({
        key: COLLEGE_KEY,
        value: { to, lastSentAt: new Date().toISOString(), includeContacts },
        updated_at: new Date().toISOString(),
      })
      if (saveError) console.error('Adresses du collège non mémorisées :', saveError.message)

      await logActivity('Classes', `a envoyé au collège la liste des parents aux conseils (${to.join(', ')})`, access)
    }

    return NextResponse.json({ ok: failed.length === 0, sent, failed })
  } catch (error) {
    return handle(error, 'Envoi impossible.')
  }
}
