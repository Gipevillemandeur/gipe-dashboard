import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOfficeAccess } from '@/lib/office-auth'
import { AREA_PERMISSIONS } from '@/lib/dashboard-data'

/*
 * HISTORIQUE COMPLET DES MODIFICATIONS (Configuration → Historique)
 *
 * GET ?area=…&actor=…&q=…&before=<id>
 *  → 50 lignes à la fois, les plus récentes d'abord.
 *  Chacun ne voit que les rubriques auxquelles il a accès.
 */

const PAGE = 50

export async function GET(request: Request) {
  const access = await getOfficeAccess()
  if (!access.authenticated) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!access.authorized || !access.permissions.includes('configuration')) {
    return NextResponse.json({ error: 'Compte non autorisé.' }, { status: 403 })
  }

  const allowed = Object.entries(AREA_PERMISSIONS)
    .filter(([, permission]) => permission === null || access.permissions.includes(permission))
    .map(([area]) => area)

  const url = new URL(request.url)
  const area = url.searchParams.get('area') || ''
  const actor = url.searchParams.get('actor') || ''
  const search = (url.searchParams.get('q') || '').replace(/[%_,()]/g, ' ').trim().slice(0, 80)
  const before = Number(url.searchParams.get('before') || 0)

  try {
    const admin = createAdminClient()

    let query = admin
      .from('gipe_activity_log')
      .select('id, created_at, actor_email, actor_position, area, summary')
      .in('area', area && allowed.includes(area) ? [area] : allowed)

    if (actor) query = query.eq('actor_email', actor)
    if (search) query = query.ilike('summary', `%${search}%`)
    if (before > 0) query = query.lt('id', before)

    const [{ data, error }, { data: people, error: peopleError }] = await Promise.all([
      query.order('id', { ascending: false }).limit(PAGE + 1),
      // Pour la liste « Personne » : qui a fait des modifications ces 6 derniers mois.
      admin
        .from('gipe_activity_log')
        .select('actor_email, actor_position')
        .in('area', allowed)
        .order('id', { ascending: false })
        .limit(2000),
    ])

    if (error || peopleError) {
      const message = error?.message || peopleError?.message || ''
      if (/gipe_activity_log/.test(message)) {
        return NextResponse.json({ error: 'Le journal n’existe pas encore : lance migration_journal_v1.sql dans Supabase.' }, { status: 500 })
      }
      throw new Error(message)
    }

    const rows = (data || []) as any[]
    const actors = new Map<string, string>()
    for (const p of (people || []) as any[]) {
      if (p.actor_email && !actors.has(p.actor_email)) actors.set(p.actor_email, p.actor_position || p.actor_email)
    }

    return NextResponse.json({
      items: rows.slice(0, PAGE).map((r) => ({
        id: r.id,
        at: r.created_at,
        email: r.actor_email,
        position: r.actor_position,
        area: r.area,
        summary: r.summary,
      })),
      more: rows.length > PAGE,
      areas: [...allowed].sort((a, b) => a.localeCompare(b, 'fr')),
      actors: [...actors.entries()]
        .map(([email, position]) => ({ email, position }))
        .sort((a, b) => a.position.localeCompare(b.position, 'fr')),
    })
  } catch (error) {
    console.error('Historique :', error)
    return NextResponse.json({ error: 'Impossible de lire l’historique.' }, { status: 500 })
  }
}
