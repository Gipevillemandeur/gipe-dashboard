/*
 * HELLOASSO — lecture des paiements et rapprochement avec le dashboard.
 *
 * Variables Vercel :
 *   HELLOASSO_CLIENT_ID, HELLOASSO_CLIENT_SECRET   (HelloAsso → Intégrations et API)
 *   HELLOASSO_ORGANIZATION_SLUG   (facultatif : nom court de l'association
 *                                  dans l'adresse HelloAsso ; par défaut celui du GIPE)
 *
 * Ce fichier ne touche pas à la base : il lit HelloAsso et prépare
 * l'écran de vérification (fonctions « pures », faciles à tester).
 */

export const HELLOASSO_API = 'https://api.helloasso.com'

export class HelloAssoError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

// admin.helloasso.com/groupement-independant-de-parents-d-eleves-du-college-de-villemandeur
export const DEFAULT_ORGANIZATION_SLUG =
  'groupement-independant-de-parents-d-eleves-du-college-de-villemandeur'

export function organizationSlug() {
  return (process.env.HELLOASSO_ORGANIZATION_SLUG || DEFAULT_ORGANIZATION_SLUG).trim()
}

export function helloAssoConfigured() {
  return Boolean(process.env.HELLOASSO_CLIENT_ID && process.env.HELLOASSO_CLIENT_SECRET)
}

/* ------------------------------------------------------------------ */
/* Lecture de HelloAsso                                                */
/* ------------------------------------------------------------------ */

export async function getHelloAssoToken(): Promise<string> {
  if (!helloAssoConfigured()) {
    throw new HelloAssoError(
      'HelloAsso n’est pas encore configuré : ajoute HELLOASSO_CLIENT_ID et HELLOASSO_CLIENT_SECRET dans Vercel.',
      503
    )
  }

  let response: Response
  try {
    response = await fetch(`${HELLOASSO_API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: process.env.HELLOASSO_CLIENT_ID as string,
        client_secret: process.env.HELLOASSO_CLIENT_SECRET as string,
      }).toString(),
      cache: 'no-store',
    })
  } catch {
    throw new HelloAssoError('Impossible de joindre HelloAsso. Réessaie dans un moment.', 502)
  }

  const data = (await response.json().catch(() => ({}))) as any

  if (!response.ok || !data?.access_token) {
    console.error('Jeton HelloAsso refusé:', response.status, JSON.stringify(data))
    throw new HelloAssoError(
      'HelloAsso refuse la connexion : vérifie la clé (client_id) et le secret (client_secret) dans Vercel.',
      401
    )
  }

  return data.access_token as string
}

/*
 * Toutes les commandes depuis `from` (avec les réponses aux questions).
 */
export async function fetchHelloAssoOrders(token: string, from: Date): Promise<any[]> {
  const slug = encodeURIComponent(organizationSlug())
  const orders: any[] = []
  let continuationToken: string | null = null

  for (let page = 0; page < 30; page++) {
    const url = new URL(`${HELLOASSO_API}/v5/organizations/${slug}/orders`)
    url.searchParams.set('from', from.toISOString())
    url.searchParams.set('pageSize', '100')
    url.searchParams.set('withDetails', 'true')
    url.searchParams.set('sortOrder', 'Asc')
    if (continuationToken) url.searchParams.set('continuationToken', continuationToken)

    let response: Response
    try {
      response = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
        cache: 'no-store',
      })
    } catch {
      throw new HelloAssoError('Impossible de joindre HelloAsso. Réessaie dans un moment.', 502)
    }

    if (response.status === 404) {
      throw new HelloAssoError(
        'Association introuvable sur HelloAsso : vérifie le nom court de l’association (HELLOASSO_ORGANIZATION_SLUG dans Vercel).',
        404
      )
    }
    if (response.status === 401 || response.status === 403) {
      throw new HelloAssoError(
        'HelloAsso refuse l’accès aux paiements : vérifie que la clé API est bien celle de l’association.',
        403
      )
    }

    const data = (await response.json().catch(() => ({}))) as any
    if (!response.ok) {
      console.error('Erreur HelloAsso commandes:', response.status, JSON.stringify(data))
      throw new HelloAssoError('HelloAsso n’a pas répondu correctement. Réessaie dans un moment.', 502)
    }

    const batch = Array.isArray(data?.data) ? data.data : []
    orders.push(...batch)

    const next = data?.pagination?.continuationToken || null
    if (batch.length === 0 || !next || next === continuationToken) break
    continuationToken = next
  }

  return orders
}

/* ------------------------------------------------------------------ */
/* Outils texte                                                        */
/* ------------------------------------------------------------------ */

// Comme gipe_simplify_name en SQL : minuscules, sans accents, espaces uniques.
export function simplify(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[œ]/g, 'oe')
    .replace(/[æ]/g, 'ae')
    .replace(/['’\-_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/(^|[\s\-'’])(\p{L})/gu, (_m, sep, letter) => sep + letter.toUpperCase())
}

function cleanName(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function parisDate(value: string | null | undefined) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date)
}

/* ------------------------------------------------------------------ */
/* Classes : « 6A », « 6ème A », « 6e a »… → la bonne classe            */
/* ------------------------------------------------------------------ */

function compactClass(value: unknown) {
  return simplify(value).replace(/[\s°]/g, '')
}

function strippedClass(value: unknown) {
  return compactClass(value).replace(/^(\d)(?:ieme|eme|em|e)?/, '$1')
}

export function matchClass(text: string, classes: { id: string; name: string }[]) {
  const wanted = String(text || '').trim()
  if (!wanted) return null

  const compact = compactClass(wanted)
  const exact = classes.filter((c) => compactClass(c.name) === compact)
  if (exact.length === 1) return exact[0]

  // « 6 » tout seul (sans lettre) ne désigne pas une classe précise.
  const stripped = strippedClass(wanted)
  if (/^\d*$/.test(stripped)) return null
  const loose = classes.filter((c) => strippedClass(c.name) === stripped)
  if (loose.length === 1) return loose[0]

  return null
}

/* ------------------------------------------------------------------ */
/* Lecture d'un article HelloAsso                                      */
/* ------------------------------------------------------------------ */

export type HaChild = {
  lastName: string
  firstName: string
  classText: string
  // nom et prénom donnés dans une seule case : à vérifier
  nameGuessed: boolean
}

export type HaItem = {
  itemId: number
  orderId: number | null
  formSlug: string | null
  formType: string | null
  itemType: string
  tierName: string
  amount: number
  paidAt: string | null
  parent: { lastName: string; firstName: string; email: string; phone: string; address: string }
  children: HaChild[]
  council: 'no' | 'child_class' | 'all_classes' | null
  cashOut: { state: string | null; date: string | null; id: number | null }
  valid: boolean
}

/*
 * « Nom Prénom » dans une seule case → nom et prénom.
 */
export function splitChildName(text: string, parentLastName: string) {
  const tokens = cleanName(text).split(' ').filter(Boolean)
  if (tokens.length === 0) return { lastName: '', firstName: '', guessed: true }
  if (tokens.length === 1) return { lastName: '', firstName: titleCase(tokens[0]), guessed: true }

  const parent = simplify(parentLastName)
  const parentSize = parent ? parent.split(' ').length : 0

  if (parentSize && parentSize < tokens.length) {
    const head = tokens.slice(0, parentSize)
    const tail = tokens.slice(tokens.length - parentSize)

    if (simplify(head.join(' ')) === parent) {
      return { lastName: head.join(' '), firstName: tokens.slice(parentSize).join(' '), guessed: false }
    }
    if (simplify(tail.join(' ')) === parent) {
      return { lastName: tail.join(' '), firstName: tokens.slice(0, tokens.length - parentSize).join(' '), guessed: false }
    }
  }

  const isUpper = (word: string) => word.length > 1 && word === word.toUpperCase() && /\p{L}/u.test(word)

  if (isUpper(tokens[0]) && !isUpper(tokens[tokens.length - 1])) {
    const count = tokens.findIndex((word) => !isUpper(word))
    return { lastName: tokens.slice(0, count).join(' '), firstName: tokens.slice(count).join(' '), guessed: false }
  }
  if (isUpper(tokens[tokens.length - 1]) && !isUpper(tokens[0])) {
    let start = tokens.length - 1
    while (start > 0 && isUpper(tokens[start - 1])) start--
    return { lastName: tokens.slice(start).join(' '), firstName: tokens.slice(0, start).join(' '), guessed: false }
  }

  // Le formulaire demandait « Nom Prénom » : on suppose cet ordre.
  return { lastName: tokens[0], firstName: tokens.slice(1).join(' '), guessed: true }
}

function councilFrom(answer: string): HaItem['council'] {
  const value = simplify(answer)
  if (!value) return null
  if (value.startsWith('non')) return 'no'
  if (value.includes('toute')) return 'all_classes'
  if (value.startsWith('oui')) return 'child_class'
  return null
}

const PAID_PAYMENT_STATES = ['Authorized', 'Registered']

export function parseOrders(orders: any[]): HaItem[] {
  const items: HaItem[] = []

  for (const order of orders || []) {
    for (const item of order?.items || []) {
      if (!item?.id) continue

      const payment =
        (order.payments || []).find((p: any) => (p.items || []).some((share: any) => share.id === item.id)) ||
        (order.payments || [])[0] ||
        null

      const fields = new Map<string, string>()
      const children: Record<number, { last?: string; first?: string; both?: string; cls?: string }> = {}
      const seen: Record<string, number> = {}
      let council: HaItem['council'] = null

      for (const field of item.customFields || []) {
        const name = simplify(field?.name)
        const answer = cleanName(field?.answer)

        const child = name.match(/^(nom prenom|nom et prenom|prenom nom|nom|prenom|classe) de l ?enfant(?: (\d))?$/)

        if (child) {
          const kind = child[1].includes(' ') ? 'both' : child[1] === 'nom' ? 'last' : child[1] === 'prenom' ? 'first' : 'cls'
          // Sans numéro : 1er, 2e, 3e enfant dans l'ordre des questions.
          seen[kind] = (seen[kind] || 0) + 1
          const index = child[2] ? Number(child[2]) : seen[kind]
          children[index] = { ...(children[index] || {}), [kind]: answer }
          continue
        }

        if (name.includes('conseil')) {
          council = councilFrom(answer)
          continue
        }

        fields.set(name, answer)
      }

      const pick = (...names: string[]) => {
        for (const name of names) {
          const value = fields.get(name)
          if (value) return value
        }
        return ''
      }

      const lastName = cleanName(item.user?.lastName || order.payer?.lastName)
      const firstName = cleanName(item.user?.firstName || order.payer?.firstName)

      const payerAddress = [order.payer?.address, [order.payer?.zipCode, order.payer?.city].filter(Boolean).join(' ')]
        .filter(Boolean)
        .join(', ')

      const parsedChildren: HaChild[] = Object.keys(children)
        .map(Number)
        .sort((a, b) => a - b)
        .map((index) => children[index])
        .map((child) => {
          if (child.last || child.first) {
            return {
              lastName: cleanName(child.last),
              firstName: cleanName(child.first),
              classText: cleanName(child.cls),
              nameGuessed: !child.last || !child.first,
            }
          }
          const split = splitChildName(child.both || '', lastName)
          return {
            lastName: split.lastName,
            firstName: split.firstName,
            classText: cleanName(child.cls),
            nameGuessed: split.guessed,
          }
        })
        .filter((child) => child.lastName || child.firstName)

      const optionsAmount = (item.options || []).reduce((sum: number, option: any) => sum + Number(option?.amount || 0), 0)
      const cents = Number(item.amount || 0) + optionsAmount

      const valid =
        item.state === 'Processed' &&
        cents > 0 &&
        (!payment || PAID_PAYMENT_STATES.includes(payment.state)) &&
        !(payment?.cashOutState === 'Refunded' || payment?.cashOutState === 'Refunding')

      items.push({
        itemId: Number(item.id),
        orderId: order.id ? Number(order.id) : null,
        formSlug: order.formSlug || null,
        formType: order.formType || null,
        itemType: String(item.type || ''),
        tierName: cleanName(item.name),
        amount: Math.round(cents) / 100,
        paidAt: parisDate(payment?.date || order.date),
        parent: {
          lastName,
          firstName,
          email: pick('adresse mail', 'adresse e mail', 'email', 'e mail', 'mail', 'courriel') || cleanName(order.payer?.email),
          phone: pick('telephone', 'numero de telephone', 'portable', 'tel'),
          address: pick('adresse', 'adresse postale') || payerAddress,
        },
        children: parsedChildren,
        council,
        cashOut: {
          state: payment?.cashOutState || null,
          date: ['Transfered', 'CashedOut'].includes(payment?.cashOutState) ? parisDate(payment?.cashOutDate) : null,
          id: payment?.idCashOut ? Number(payment.idCashOut) : null,
        },
        valid,
      })
    }
  }

  return items
}

/* ------------------------------------------------------------------ */
/* Rapprochement avec le dashboard                                     */
/* ------------------------------------------------------------------ */

export type ExistingMembership = {
  id: string
  adherentId: string
  lastName: string
  firstName: string
  email: string | null
  paymentReceived: boolean
  paymentMethod: string | null
  amount: number | null
}

export type KnownAdherent = { id: string; lastName: string; firstName: string; email: string | null }

export type ManualIncome = { id: string; label: string; amount: number; date: string; paymentMethod: string | null }

export type PreviewChild = {
  lastName: string
  firstName: string
  classText: string
  classId: string | null
  nameGuessed: boolean
}

export type PreviewAction = 'create' | 'complete' | 'link' | 'replace' | 'ignore'

export type PreviewRow = {
  itemId: number
  kind: 'membership' | 'income'
  group: 'new' | 'existing' | 'check'
  reasons: string[]
  actions: PreviewAction[]
  defaultAction: PreviewAction | null
  amount: number
  paidAt: string | null
  tierName: string
  formSlug: string | null
  parent: HaItem['parent']
  children: PreviewChild[]
  council: 'no' | 'child_class' | 'all_classes'
  renewalOf: string | null
  membership: { id: string; label: string; detail: string } | null
  transaction: { id: string; label: string; amount: number; date: string } | null
  cashOut: HaItem['cashOut']
}

const METHOD_LABELS: Record<string, string> = {
  cheque: 'chèque',
  cash: 'espèces',
  transfer: 'virement',
  online: 'paiement en ligne',
  other: 'autre',
}

function euro(value: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value)
}

function sameName(aLast: string, aFirst: string, bLast: string, bFirst: string) {
  const al = simplify(aLast)
  const af = simplify(aFirst)
  const bl = simplify(bLast)
  const bf = simplify(bFirst)
  if (!al || !af) return false
  // Nom et prénom parfois inversés par les familles.
  return (al === bl && af === bf) || (al === bf && af === bl)
}

function sameEmail(a: string | null | undefined, b: string | null | undefined) {
  const x = String(a || '').trim().toLowerCase()
  const y = String(b || '').trim().toLowerCase()
  return Boolean(x && y && x === y)
}

export function buildPreview(
  items: HaItem[],
  context: {
    importedIds: Set<number>
    memberships: ExistingMembership[]
    adherents: KnownAdherent[]
    manualIncomes: ManualIncome[]
    classes: { id: string; name: string }[]
    linkedTransactionIds?: Set<string>
    linkedMembershipIds?: Set<string>
  }
): PreviewRow[] {
  const rows: PreviewRow[] = []
  const usedMemberships = new Set(context.linkedMembershipIds || [])
  const usedTransactions = new Set(context.linkedTransactionIds || [])

  for (const item of items) {
    if (!item.valid || context.importedIds.has(item.itemId)) continue

    const base = {
      itemId: item.itemId,
      amount: item.amount,
      paidAt: item.paidAt,
      tierName: item.tierName,
      formSlug: item.formSlug,
      parent: item.parent,
      cashOut: item.cashOut,
      council: item.council || 'no',
      renewalOf: null as string | null,
      membership: null as PreviewRow['membership'],
      transaction: null as PreviewRow['transaction'],
    }

    /* ---------- Don, billet… : simple recette ---------- */
    if (item.itemType !== 'Membership') {
      const manual = context.manualIncomes.find(
        (income) =>
          !usedTransactions.has(income.id) &&
          income.paymentMethod === 'online' &&
          Math.abs(income.amount - item.amount) < 0.01 &&
          simplify(income.label).includes(simplify(item.parent.lastName))
      )

      if (manual) usedTransactions.add(manual.id)

      rows.push({
        ...base,
        kind: 'income',
        group: manual ? 'check' : 'new',
        reasons: manual ? [`Une recette semblable existe déjà : « ${manual.label} » (${euro(manual.amount)}).`] : [],
        actions: manual ? ['link', 'create', 'ignore'] : ['create', 'ignore'],
        defaultAction: manual ? null : 'create',
        children: [],
        transaction: manual ? { id: manual.id, label: manual.label, amount: manual.amount, date: manual.date } : null,
      })
      continue
    }

    /* ---------- Adhésion ---------- */
    const children: PreviewChild[] = item.children.map((child) => {
      const match = matchClass(child.classText, context.classes)
      return { ...child, classId: match?.id || null }
    })

    const membership =
      context.memberships.find(
        (m) => !usedMemberships.has(m.id) && sameName(m.lastName, m.firstName, item.parent.lastName, item.parent.firstName)
      ) ||
      context.memberships.find((m) => !usedMemberships.has(m.id) && sameEmail(m.email, item.parent.email))

    if (membership) {
      usedMemberships.add(membership.id)
      const label = `${membership.lastName.toUpperCase()} ${membership.firstName}`
      const sameAmount = membership.amount !== null && Math.abs(Number(membership.amount) - item.amount) < 0.01

      if (membership.paymentReceived && membership.paymentMethod === 'online' && sameAmount) {
        rows.push({
          ...base,
          kind: 'membership',
          group: 'existing',
          reasons: [],
          actions: ['link', 'ignore'],
          defaultAction: 'link',
          children,
          membership: { id: membership.id, label, detail: `déjà payée en ligne (${euro(item.amount)})` },
        })
        continue
      }

      if (!membership.paymentReceived) {
        rows.push({
          ...base,
          kind: 'membership',
          group: 'existing',
          reasons: [],
          actions: ['complete', 'link', 'ignore'],
          defaultAction: 'complete',
          children,
          membership: { id: membership.id, label, detail: 'saisie sans paiement : le paiement HelloAsso y sera ajouté' },
        })
        continue
      }

      const reasons: string[] = []
      if (membership.paymentMethod !== 'online') {
        reasons.push(
          `${label} est déjà adhérent(e), payé par ${METHOD_LABELS[membership.paymentMethod || ''] || 'un autre moyen'} : a-t-il/elle payé deux fois ?`
        )
      } else if (!sameAmount) {
        reasons.push(
          `${label} est déjà adhérent(e) avec un montant différent (${euro(Number(membership.amount || 0))} dans le dashboard, ${euro(item.amount)} sur HelloAsso).`
        )
      }

      rows.push({
        ...base,
        kind: 'membership',
        group: 'check',
        reasons,
        actions: ['link', 'ignore'],
        defaultAction: null,
        children,
        membership: {
          id: membership.id,
          label,
          detail: `payée par ${METHOD_LABELS[membership.paymentMethod || ''] || '?'} (${euro(Number(membership.amount || 0))})`,
        },
      })
      continue
    }

    // Recette saisie à la main dans la Trésorerie ?
    const manual = context.manualIncomes.find(
      (income) =>
        !usedTransactions.has(income.id) &&
        income.paymentMethod === 'online' &&
        Math.abs(income.amount - item.amount) < 0.01 &&
        simplify(income.label).includes(simplify(item.parent.lastName))
    )
    if (manual) usedTransactions.add(manual.id)

    const previous =
      context.adherents.find((a) => sameName(a.lastName, a.firstName, item.parent.lastName, item.parent.firstName)) ||
      context.adherents.find((a) => sameEmail(a.email, item.parent.email))

    const reasons: string[] = []
    if (!item.parent.lastName || !item.parent.firstName) reasons.push('Nom ou prénom du parent manquant.')
    if (children.length === 0) reasons.push('Aucun enfant indiqué.')
    for (const child of children) {
      const who = `${child.firstName} ${child.lastName}`.trim() || 'un enfant'
      if (child.nameGuessed) reasons.push(`Nom / prénom de ${who} à vérifier.`)
      if (!child.classId) {
        reasons.push(
          child.classText ? `Classe « ${child.classText} » de ${who} non reconnue : choisis-la.` : `Classe de ${who} à choisir.`
        )
      }
    }
    if (manual) {
      reasons.unshift(
        `Une recette saisie à la main ressemble à ce paiement : « ${manual.label} » (${euro(manual.amount)}). « Remplacer » la transforme en vraie adhésion.`
      )
    }

    rows.push({
      ...base,
      kind: 'membership',
      group: reasons.length ? 'check' : 'new',
      reasons,
      actions: manual ? ['replace', 'create', 'link', 'ignore'] : ['create', 'ignore'],
      defaultAction: reasons.length ? null : 'create',
      children,
      renewalOf: previous?.id || null,
      transaction: manual ? { id: manual.id, label: manual.label, amount: manual.amount, date: manual.date } : null,
    })
  }

  return rows
}
