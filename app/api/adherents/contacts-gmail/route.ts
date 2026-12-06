import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireOfficePermission } from '@/lib/office-auth'
import { logActivity } from '@/lib/activity'
import { getDriveConnectionInfo } from '@/lib/google-drive'
import {
  ContactsError,
  getContactsToken,
  loadMembershipForSync,
  newContext,
  syncMembership,
} from '@/lib/google-contacts'

/*
 * CONTACTS GMAIL (page Adhérents)
 *
 * GET  → état : compte relié, adhésions envoyées / à envoyer, groupes.
 * POST { action: 'sync' }    → envoie les adhésions pas encore envoyées
 *                              (par paquets ; la page rappelle tant qu'il en reste).
 *      { action: 'resync' }  → tout renvoyer (après un changement de classes…).
 */

export const maxDuration = 60

const BATCH = 10
const TIME_BUDGET_MS = 40_000

function fail(message: string, status = 400, code?: string) {
  return NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status })
}

async function guard() {
  try {
    await requireOfficePermission('members')
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'AUTHENTICATION_REQUIRED') return fail('Non authentifié.', 401)
    return fail('Compte non autorisé.', 403)
  }
}

async function activeYear(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.from('school_years').select('id, label').eq('is_active', true).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

function sqlMissing(message: string) {
  return /google_synced_at|gipe_google_groups|google_contact/.test(message)
}

export async function GET() {
  const denied = await guard()
  if (denied) return denied

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    const google = await getDriveConnectionInfo()

    if (!year) return NextResponse.json({ ready: true, connected: google.connected, total: 0, pending: 0, groups: [] })

    const [memberships, groups] = await Promise.all([
      admin.from('gipe_memberships').select('id, google_synced_at').eq('school_year_id', year.id),
      admin.from('gipe_google_groups').select('name').eq('school_year_id', year.id),
    ])

    if (memberships.error || groups.error) {
      const message = memberships.error?.message || groups.error?.message || ''
      if (sqlMissing(message)) {
        return NextResponse.json({ ready: false, connected: google.connected, account: google.email })
      }
      throw new Error(message)
    }

    const rows = (memberships.data || []) as any[]

    // Droit « contacts » accordé par Google ?
    let accessProblem: string | null = null
    if (google.connected) {
      try {
        await getContactsToken()
      } catch (error) {
        accessProblem = error instanceof Error ? error.message : 'Accès Google impossible.'
      }
    }

    return NextResponse.json({
      ready: true,
      connected: google.connected,
      accessProblem,
      account: google.email,
      total: rows.length,
      pending: rows.filter((row) => !row.google_synced_at).length,
      groups: ((groups.data || []) as any[])
        .map((g) => g.name as string)
        .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })),
    })
  } catch (error) {
    console.error('État contacts Gmail :', error)
    return fail(error instanceof Error ? error.message : 'Impossible de lire l’état des contacts Gmail.', 500)
  }
}

export async function POST(request: Request) {
  const denied = await guard()
  if (denied) return denied

  const body = (await request.json().catch(() => null)) as { action?: string; skip?: unknown } | null
  const action = body?.action
  // Adhésions déjà en échec pendant cet envoi : on passe aux suivantes.
  const skip = (Array.isArray(body?.skip) ? body!.skip : [])
    .map(String)
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 500)

  if (action !== 'sync' && action !== 'resync') return fail('Action inconnue.')

  try {
    const admin = createAdminClient()
    const year = await activeYear(admin)
    if (!year) return fail('Aucune année scolaire active.', 409)

    // Vérifie l'accès Google avant de toucher à quoi que ce soit.
    const token = await getContactsToken()

    if (action === 'resync') {
      const { error } = await admin
        .from('gipe_memberships')
        .update({ google_synced_at: null })
        .eq('school_year_id', year.id)
      if (error) {
        if (sqlMissing(error.message)) return fail('Lance d’abord migration_contacts_v1.sql dans Supabase.', 500)
        throw new Error(error.message)
      }
    }

    let pendingQuery = admin
      .from('gipe_memberships')
      .select('id')
      .eq('school_year_id', year.id)
      .is('google_synced_at', null)

    if (skip.length > 0) pendingQuery = pendingQuery.not('id', 'in', `(${skip.join(',')})`)

    const { data, error } = await pendingQuery.order('created_at', { ascending: true }).limit(BATCH)

    if (error) {
      if (sqlMissing(error.message)) return fail('Lance d’abord migration_contacts_v1.sql dans Supabase.', 500)
      throw new Error(error.message)
    }

    const ctx = newContext(token)
    const started = Date.now()
    const errors: { membershipId: string; name: string; message: string }[] = []
    let done = 0

    for (const row of (data || []) as any[]) {
      if (Date.now() - started > TIME_BUDGET_MS) break

      const item = await loadMembershipForSync(admin, row.id)
      if (!item) continue

      try {
        await syncMembership(admin, ctx, item)
        done++
      } catch (syncError) {
        // Accès Google impossible : inutile de continuer.
        if (syncError instanceof ContactsError && ['NOT_CONNECTED', 'SCOPE_MISSING', 'API_DISABLED', 'RATE_LIMIT'].includes(syncError.code)) {
          if (done === 0) return fail(syncError.message, 503, syncError.code)
          break
        }
        // Reste « à envoyer » : elle repartira au prochain clic sur « Envoyer vers Gmail ».
        errors.push({
          membershipId: item.membershipId,
          name: `${item.adherent.lastName.toUpperCase()} ${item.adherent.firstName}`.trim(),
          message: syncError instanceof Error ? syncError.message : 'erreur',
        })
      }
    }

    let countQuery = admin
      .from('gipe_memberships')
      .select('id', { count: 'exact', head: true })
      .eq('school_year_id', year.id)
      .is('google_synced_at', null)

    const failedNow = [...skip, ...errors.map((e) => e.membershipId)]
    if (failedNow.length > 0) countQuery = countQuery.not('id', 'in', `(${failedNow.join(',')})`)

    const { count } = await countQuery

    if (done > 0) {
      await logActivity('Adhérents', `a envoyé ${done} adhérent${done > 1 ? 's' : ''} vers les contacts Gmail`)
    }

    return NextResponse.json({ ok: true, done, errors, remaining: count ?? 0 })
  } catch (error) {
    if (error instanceof ContactsError) return fail(error.message, 503, error.code)
    console.error('Synchronisation contacts Gmail :', error)
    return fail(error instanceof Error ? error.message : 'Synchronisation impossible.', 500)
  }
}
