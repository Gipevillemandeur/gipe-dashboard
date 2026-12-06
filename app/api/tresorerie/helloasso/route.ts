import { NextResponse, after } from 'next/server'
import { syncMembershipsQuietly } from '@/lib/google-contacts'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOfficeAccess, requireOfficePermission } from '@/lib/office-auth'
import { euros, logActivity } from '@/lib/activity'
import {
  HelloAssoError,
  buildPreview,
  fetchHelloAssoOrders,
  getHelloAssoToken,
  helloAssoConfigured,
  parseOrders,
  type HaItem,
  type PreviewAction,
  type PreviewRow,
} from '@/lib/helloasso'

/*
 * IMPORT HELLOASSO (Trésorerie)
 *
 * GET  → écran de vérification : paiements HelloAsso pas encore importés,
 *        classés « Nouveau » / « Déjà saisi » / « À vérifier ».
 *        Met aussi à jour les dates de versement HelloAsso connues.
 * POST { decisions: [{ itemId, action, parent?, children?, council? }] }
 *      → applique les choix. Chaque paiement n'est importé qu'une fois.
 */

export const maxDuration = 60

type Admin = ReturnType<typeof createAdminClient>

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

async function guard() {
  try {
    await requireOfficePermission('treasury')
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'AUTHENTICATION_REQUIRED') return fail('Non authentifié.', 401)
    return fail('Compte non autorisé.', 403)
  }
}

function handleError(error: unknown, fallback: string) {
  if (error instanceof HelloAssoError) return fail(error.message, error.status)
  const message = error instanceof Error ? error.message : ''
  if (/gipe_helloasso_items/.test(message)) {
    return fail('Lance d’abord migration_helloasso_v1.sql dans Supabase.', 500)
  }
  console.error(fallback, error)
  return fail(message || fallback, 500)
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

/* Début de l'année scolaire « 2026-2027 » → 1er juillet 2026. */
function yearStart(label: string) {
  const first = Number(String(label).slice(0, 4))
  return new Date(Date.UTC(Number.isFinite(first) && first > 2000 ? first : new Date().getFullYear(), 6, 1))
}

async function loadContext(admin: Admin, yearId: string) {
  const [membershipsResult, adherentsResult, transactionsResult, classesResult, importedResult] = await Promise.all([
    admin
      .from('gipe_memberships')
      .select('id, adherent_id, payment_received, payment_method, amount, gipe_adherents ( last_name, first_name, email )')
      .eq('school_year_id', yearId),
    admin.from('gipe_adherents').select('id, last_name, first_name, email'),
    admin
      .from('gipe_transactions')
      .select('id, label, amount, transaction_date, payment_method, membership_id, transaction_type')
      .eq('school_year_id', yearId)
      .eq('transaction_type', 'income')
      .is('membership_id', null),
    admin.from('classes').select('id, name').eq('school_year_id', yearId).eq('active', true),
    admin
      .from('gipe_helloasso_items')
      .select('helloasso_item_id, membership_id, transaction_id, cash_out_state, cash_out_date, cash_out_id'),
  ])

  for (const result of [membershipsResult, adherentsResult, transactionsResult, classesResult, importedResult]) {
    if (result.error) throw new Error(result.error.message)
  }

  const imported = (importedResult.data || []) as any[]

  return {
    imported,
    context: {
      importedIds: new Set<number>(imported.map((row) => Number(row.helloasso_item_id))),
      linkedMembershipIds: new Set<string>(imported.map((row) => row.membership_id).filter(Boolean)),
      linkedTransactionIds: new Set<string>(imported.map((row) => row.transaction_id).filter(Boolean)),
      memberships: (membershipsResult.data || []).map((m: any) => {
        const adherent = one<any>(m.gipe_adherents) || {}
        return {
          id: m.id,
          adherentId: m.adherent_id,
          lastName: adherent.last_name || '',
          firstName: adherent.first_name || '',
          email: adherent.email || null,
          paymentReceived: Boolean(m.payment_received),
          paymentMethod: m.payment_method || null,
          amount: m.amount === null || m.amount === undefined ? null : Number(m.amount),
        }
      }),
      adherents: (adherentsResult.data || []).map((a: any) => ({
        id: a.id,
        lastName: a.last_name || '',
        firstName: a.first_name || '',
        email: a.email || null,
      })),
      manualIncomes: (transactionsResult.data || []).map((t: any) => ({
        id: t.id,
        label: t.label || '',
        amount: Number(t.amount || 0),
        date: t.transaction_date,
        paymentMethod: t.payment_method || null,
      })),
      classes: (classesResult.data || [])
        .filter((c: any) => String(c.name).trim().toUpperCase() !== 'TEST')
        .map((c: any) => ({ id: c.id, name: c.name }))
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'fr', { numeric: true })),
    },
  }
}

/*
 * Dates de versement HelloAsso → mémoire de l'import
 * (sert à proposer « Versement reçu » avec la bonne date).
 */
async function refreshCashOut(admin: Admin, items: HaItem[], imported: any[]) {
  const byId = new Map(imported.map((row) => [Number(row.helloasso_item_id), row]))
  let updated = 0

  for (const item of items) {
    const row = byId.get(item.itemId)
    if (!row) continue
    if (
      (row.cash_out_state || null) === item.cashOut.state &&
      (row.cash_out_date || null) === item.cashOut.date &&
      (row.cash_out_id === null || row.cash_out_id === undefined ? null : Number(row.cash_out_id)) === item.cashOut.id
    ) {
      continue
    }

    const { error } = await admin
      .from('gipe_helloasso_items')
      .update({ cash_out_state: item.cashOut.state, cash_out_date: item.cashOut.date, cash_out_id: item.cashOut.id })
      .eq('helloasso_item_id', item.itemId)

    if (!error) updated++
  }

  return updated
}

async function prepare(admin: Admin) {
  const { data: year, error } = await admin
    .from('school_years')
    .select('id, label')
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!year) throw new HelloAssoError('Aucune année scolaire active.', 409)

  const token = await getHelloAssoToken()
  const orders = await fetchHelloAssoOrders(token, yearStart(year.label))
  const items = parseOrders(orders)
  const { imported, context } = await loadContext(admin, year.id)
  const rows = buildPreview(items, context)

  return { year, items, imported, context, rows }
}

/* ------------------------------------------------------------------ */
/* GET : écran de vérification                                         */
/* ------------------------------------------------------------------ */

export async function GET() {
  const denied = await guard()
  if (denied) return denied

  if (!helloAssoConfigured()) {
    return NextResponse.json({ configured: false, rows: [], classes: [] })
  }

  try {
    const admin = createAdminClient()
    const { year, items, imported, context, rows } = await prepare(admin)
    const payoutsUpdated = await refreshCashOut(admin, items, imported)

    return NextResponse.json({
      configured: true,
      schoolYear: year.label,
      rows,
      classes: context.classes,
      alreadyImported: items.filter((item) => context.importedIds.has(item.itemId)).length,
      payoutsUpdated,
    })
  } catch (error) {
    return handleError(error, 'Impossible de lire HelloAsso.')
  }
}

/* ------------------------------------------------------------------ */
/* POST : appliquer les choix                                          */
/* ------------------------------------------------------------------ */

type Decision = {
  itemId: number
  action: PreviewAction
  parent?: Partial<PreviewRow['parent']>
  children?: { lastName: string; firstName: string; classId: string | null }[]
  council?: string
}

const COUNCIL_VALUES = ['no', 'child_class', 'all_classes']

function rpcMessage(message: string) {
  return message.replace(/^(DUPLICATE|SHARED_CHILD|INVALID):\s*/, '')
}

export async function POST(request: Request) {
  const denied = await guard()
  if (denied) return denied

  const body = (await request.json().catch(() => null)) as { decisions?: Decision[] } | null
  const decisions = (Array.isArray(body?.decisions) ? body!.decisions : []).filter(
    (d) => d && Number.isFinite(Number(d.itemId)) && d.action
  )

  if (decisions.length === 0) return fail('Aucun paiement choisi.')

  try {
    const admin = createAdminClient()
    const access = await getOfficeAccess()
    const who = access.email || null

    // On relit HelloAsso : les montants viennent de HelloAsso, pas du navigateur.
    const { year, items, context, rows } = await prepare(admin)
    const rowById = new Map(rows.map((row) => [row.itemId, row]))
    const itemById = new Map(items.map((item) => [item.itemId, item]))
    const classIds = new Set(context.classes.map((c) => c.id))

    const results: { itemId: number; ok: boolean; message: string }[] = []
    // Adhésions à envoyer vers les contacts Gmail (une à une, après la réponse).
    const toGmail: string[] = []
    let total = 0

    const remember = async (row: PreviewRow, item: HaItem, status: string, membershipId: string | null, transactionId: string | null) => {
      const { error } = await admin.from('gipe_helloasso_items').insert({
        helloasso_item_id: row.itemId,
        order_id: item.orderId,
        school_year_id: year.id,
        form_slug: item.formSlug,
        item_type: item.itemType,
        payer_name: `${item.parent.lastName.toUpperCase()} ${item.parent.firstName}`.trim(),
        amount: item.amount,
        paid_at: item.paidAt,
        status,
        membership_id: membershipId,
        transaction_id: transactionId,
        cash_out_state: item.cashOut.state,
        cash_out_date: item.cashOut.date,
        cash_out_id: item.cashOut.id,
        imported_by: who,
      })
      if (error) throw new Error(error.message)
    }

    for (const decision of decisions) {
      const itemId = Number(decision.itemId)
      const row = rowById.get(itemId)
      const item = itemById.get(itemId)
      const name = item ? `${item.parent.lastName.toUpperCase()} ${item.parent.firstName}`.trim() : `n° ${itemId}`

      if (!row || !item) {
        results.push({ itemId, ok: false, message: `${name} : déjà importé ou introuvable sur HelloAsso.` })
        continue
      }

      if (!row.actions.includes(decision.action)) {
        results.push({ itemId, ok: false, message: `${name} : choix impossible pour ce paiement.` })
        continue
      }

      try {
        /* ---------- Écarter ---------- */
        if (decision.action === 'ignore') {
          await remember(row, item, 'ignored', null, null)
          results.push({ itemId, ok: true, message: `${name} : écarté.` })
          continue
        }

        /* ---------- Relier à une saisie existante ---------- */
        if (decision.action === 'link') {
          await remember(row, item, 'linked', row.membership?.id || null, row.membership ? null : row.transaction?.id || null)
          results.push({ itemId, ok: true, message: `${name} : relié à la saisie existante.` })
          continue
        }

        /* ---------- Recette simple (don, billet…) ---------- */
        if (row.kind === 'income') {
          const category = /donation/i.test(item.itemType) ? 'Don' : 'Autre recette'
          const label = `HelloAsso – ${item.tierName || category} – ${name}`.slice(0, 200)

          const { data, error } = await admin
            .from('gipe_transactions')
            .insert({
              school_year_id: year.id,
              transaction_date: item.paidAt,
              transaction_type: 'income',
              category,
              label,
              amount: item.amount,
              payment_method: 'online',
              account: 'helloasso',
              note: 'Importé de HelloAsso',
            })
            .select('id')
            .single()

          if (error) throw new Error(error.message)
          await remember(row, item, 'imported', null, data.id)
          total += item.amount
          results.push({ itemId, ok: true, message: `${name} : recette de ${euros(item.amount)} ajoutée.` })
          continue
        }

        /* ---------- Adhésion : compléter une saisie sans paiement ---------- */
        if (decision.action === 'complete') {
          const membershipId = row.membership?.id
          const { data: membership, error } = await admin
            .from('gipe_memberships')
            .select(`
              id, renewal, council_participation, board_member, ca_member,
              gipe_adherents ( last_name, first_name, address, phone, email ),
              gipe_membership_children ( class_id, gipe_children ( id, last_name, first_name ) )
            `)
            .eq('id', membershipId as string)
            .maybeSingle()

          if (error) throw new Error(error.message)
          if (!membership) throw new Error('adhésion introuvable')

          const adherent = one<any>((membership as any).gipe_adherents) || {}

          const { error: rpcError } = await admin.rpc('gipe_save_membership', {
            p_payload: {
              membershipId,
              lastName: adherent.last_name,
              firstName: adherent.first_name,
              address: adherent.address || item.parent.address || '',
              phone: adherent.phone || item.parent.phone || '',
              email: adherent.email || item.parent.email || '',
              renewal: Boolean((membership as any).renewal),
              councilParticipation: (membership as any).council_participation || 'no',
              boardMember: Boolean((membership as any).board_member),
              caMember: Boolean((membership as any).ca_member),
              paymentReceived: true,
              paymentDate: item.paidAt,
              paymentMethod: 'online',
              chequeNumber: null,
              amount: item.amount,
              allowSharedChildren: true,
              children: ((membership as any).gipe_membership_children || []).map((link: any) => {
                const child = one<any>(link.gipe_children) || {}
                return { id: child.id, lastName: child.last_name, firstName: child.first_name, classId: link.class_id }
              }),
            },
          })

          if (rpcError) throw new Error(rpcMessage(rpcError.message))
          await remember(row, item, 'imported', membershipId as string, null)
          toGmail.push(membershipId as string)
          total += item.amount
          results.push({ itemId, ok: true, message: `${name} : paiement de ${euros(item.amount)} ajouté à l’adhésion.` })
          continue
        }

        /* ---------- Adhésion : créer (ou remplacer une recette manuelle) ---------- */
        const parent = { ...row.parent, ...(decision.parent || {}) }
        const lastName = String(parent.lastName || '').trim()
        const firstName = String(parent.firstName || '').trim()

        if (!lastName || !firstName) {
          results.push({ itemId, ok: false, message: `${name} : nom et prénom du parent obligatoires.` })
          continue
        }

        const children = (decision.children || row.children)
          .map((child) => ({
            lastName: String(child.lastName || '').trim(),
            firstName: String(child.firstName || '').trim(),
            classId: child.classId && classIds.has(child.classId) ? child.classId : null,
          }))
          .filter((child) => child.lastName && child.firstName)

        const council = COUNCIL_VALUES.includes(String(decision.council)) ? String(decision.council) : row.council

        const { data, error: rpcError } = await admin.rpc('gipe_save_membership', {
          p_payload: {
            membershipId: null,
            adherentId: row.renewalOf,
            lastName,
            firstName,
            address: String(parent.address || ''),
            phone: String(parent.phone || ''),
            email: String(parent.email || ''),
            renewal: Boolean(row.renewalOf),
            councilParticipation: council,
            boardMember: false,
            caMember: false,
            paymentReceived: true,
            paymentDate: item.paidAt,
            paymentMethod: 'online',
            chequeNumber: null,
            amount: item.amount,
            allowSharedChildren: true,
            children,
          },
        })

        if (rpcError) throw new Error(rpcMessage(rpcError.message))

        const membershipId = (data as any)?.membershipId || null

        // « Remplacer » : la recette saisie à la main est supprimée
        // (seulement maintenant que l'adhésion est bien créée).
        if (decision.action === 'replace' && row.transaction?.id) {
          await admin.from('gipe_transactions').delete().eq('id', row.transaction.id).is('membership_id', null)
        }

        await remember(row, item, 'imported', membershipId, null)
        if (membershipId) toGmail.push(membershipId)
        total += item.amount
        results.push({
          itemId,
          ok: true,
          message: `${lastName.toUpperCase()} ${firstName} : adhésion enregistrée (${euros(item.amount)}).`,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'erreur'
        results.push({
          itemId,
          ok: false,
          message: /duplicate key|gipe_helloasso_items_pkey/.test(message)
            ? `${name} : déjà importé entre-temps.`
            : `${name} : ${message}`,
        })
      }
    }

    const done = results.filter((r) => r.ok).length

    if (toGmail.length > 0) after(() => syncMembershipsQuietly(toGmail))

    if (done > 0) {
      await logActivity(
        'Trésorerie',
        `a importé ${done} paiement${done > 1 ? 's' : ''} HelloAsso${total > 0 ? ` (${euros(total)})` : ''}`
      )
    }

    return NextResponse.json({ ok: true, done, failed: results.length - done, results })
  } catch (error) {
    return handleError(error, 'Import HelloAsso impossible.')
  }
}
