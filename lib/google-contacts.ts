/*
 * CONTACTS GMAIL DES ADHÉRENTS
 *
 * Compte Google : celui relié au dashboard (Docs Drive),
 * normalement contact@gipevillemandeur.com.
 *
 * - Groupe « Adhérents GIPE » : tous les parents adhérents de l'année.
 * - Un groupe par classe : « GIPE – 6A », « GIPE – 4C »…
 *   (un parent est dans la classe de chacun de ses enfants).
 * - Jamais de doublon : on réutilise le contact déjà relié à la fiche,
 *   sinon un contact existant avec la même adresse e-mail, sinon
 *   on le crée.
 * - À la clôture : les groupes de l'année sont supprimés,
 *   les contacts restent.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { GOOGLE_CONTACTS_SCOPE, getGoogleAccess } from '@/lib/google-drive'

const API = 'https://people.googleapis.com/v1'

export const ALL_MEMBERS_GROUP = 'Adhérents GIPE'

export function classGroupName(className: string) {
  return `GIPE – ${className.trim()}`
}

type Admin = ReturnType<typeof createAdminClient>

export class ContactsError extends Error {
  code: string
  constructor(message: string, code = 'CONTACTS_ERROR') {
    super(message)
    this.code = code
  }
}

/* ------------------------------------------------------------------ */
/* Accès Google                                                        */
/* ------------------------------------------------------------------ */

export async function getContactsToken() {
  let access: { accessToken: string; scopes: string[] }

  try {
    access = await getGoogleAccess()
  } catch (error) {
    if (error instanceof Error && error.message === 'DRIVE_NOT_CONNECTED') {
      throw new ContactsError(
        'Le compte Google n’est pas relié (ou l’accès a expiré) : le Président doit le reconnecter dans Docs Drive.',
        'NOT_CONNECTED'
      )
    }
    throw error
  }

  if (access.scopes.length > 0 && !access.scopes.includes(GOOGLE_CONTACTS_SCOPE)) {
    throw new ContactsError(
      'Le dashboard n’a pas encore le droit de gérer les contacts Gmail : le Président doit cliquer sur « Reconnecter Google » dans Docs Drive et accepter l’accès aux contacts.',
      'SCOPE_MISSING'
    )
  }

  return access.accessToken
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Google demande des modifications « l'une après l'autre » : on espace les écritures.
let lastWrite = 0
const WRITE_GAP_MS = 350

async function people<T = any>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown; allow404?: boolean } = {}
): Promise<T | null> {
  const method = init.method || 'GET'

  // Jusqu'à 5 essais quand Google répond « opération interrompue » (ABORTED),
  // « trop de demandes » ou une erreur passagère.
  for (let attempt = 0; ; attempt++) {
    if (method !== 'GET') {
      const wait = lastWrite + WRITE_GAP_MS - Date.now()
      if (wait > 0) await sleep(wait)
      lastWrite = Date.now()
    }

    let response: Response

    try {
      response = await fetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: 'no-store',
      })
    } catch {
      if (attempt < 2) {
        await sleep(1000 * (attempt + 1))
        continue
      }
      throw new ContactsError('Impossible de joindre Google Contacts. Réessaie dans un moment.')
    }

    if (response.status === 404 && init.allow404) return null
    if (response.status === 204) return {} as T

    const data = (await response.json().catch(() => ({}))) as any

    if (response.ok) return data as T

    const message = String(data?.error?.message || '')
    const status = String(data?.error?.status || '')
    const reason = JSON.stringify(data?.error?.details || '')

    const transient =
      response.status === 409 ||
      response.status === 429 ||
      response.status === 500 ||
      response.status === 503 ||
      status === 'ABORTED' ||
      /aborted/i.test(message)

    if (transient && attempt < 4) {
      await sleep(Math.min(8000, 700 * 2 ** attempt))
      continue
    }

    console.error('Erreur Google Contacts:', response.status, status, message)

    if (response.status === 403 && /SERVICE_DISABLED|has not been used|is disabled/i.test(message + reason)) {
      throw new ContactsError(
        'L’API « Google People » n’est pas activée pour l’application Google du dashboard : active-la dans Google Cloud (API et services → Bibliothèque → People API).',
        'API_DISABLED'
      )
    }
    if (response.status === 403 && /insufficient|scope/i.test(message + reason)) {
      throw new ContactsError(
        'Le dashboard n’a pas le droit de gérer les contacts Gmail : reconnecte Google dans Docs Drive en acceptant l’accès aux contacts.',
        'SCOPE_MISSING'
      )
    }
    if (response.status === 429) {
      throw new ContactsError('Google limite le nombre de demandes : réessaie dans une minute.', 'RATE_LIMIT')
    }
    if (response.status === 401) {
      throw new ContactsError('L’accès Google a expiré : reconnecte Google dans Docs Drive.', 'NOT_CONNECTED')
    }
    if (response.status === 404) {
      throw new ContactsError('Google ne trouve pas encore cet élément (il vient sans doute d’être créé).', 'NOT_FOUND')
    }
    if (transient) {
      throw new ContactsError('Google est occupé : clique de nouveau sur « Envoyer vers Gmail » dans une minute.', 'BUSY')
    }

    throw new ContactsError(message ? `Google Contacts : ${message}` : 'Google Contacts n’a pas répondu correctement.')
  }
}

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */

const lower = (value: unknown) => String(value ?? '').trim().toLowerCase()
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '').replace(/^33/, '0')
const simple = (value: unknown) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')

type Person = {
  resourceName: string
  etag?: string
  names?: { givenName?: string; familyName?: string }[]
  emailAddresses?: { value?: string; type?: string }[]
  phoneNumbers?: { value?: string; type?: string }[]
  addresses?: { formattedValue?: string; streetAddress?: string; type?: string }[]
  memberships?: { contactGroupMembership?: { contactGroupResourceName?: string } }[]
  metadata?: { deleted?: boolean }
}

const PERSON_FIELDS = 'names,emailAddresses,phoneNumbers,addresses,memberships,metadata'

/*
 * Contexte partagé pendant une synchronisation (évite de relire
 * la liste des contacts et des groupes pour chaque adhérent).
 */
export type SyncContext = {
  token: string
  byEmail?: Map<string, string>
  googleGroups?: Map<string, string>
  yearGroups: Map<string, Map<string, string>>
}

export function newContext(token: string): SyncContext {
  return { token, yearGroups: new Map() }
}

/* Tous les contacts (une fois) → adresse e-mail → contact. */
async function contactsByEmail(ctx: SyncContext) {
  if (ctx.byEmail) return ctx.byEmail
  const map = new Map<string, string>()
  let pageToken = ''

  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ personFields: 'emailAddresses', pageSize: '1000' })
    if (pageToken) query.set('pageToken', pageToken)
    const data = await people<any>(ctx.token, `/people/me/connections?${query}`)
    for (const person of data?.connections || []) {
      for (const email of person.emailAddresses || []) {
        const key = lower(email.value)
        if (key && !map.has(key)) map.set(key, person.resourceName)
      }
    }
    pageToken = data?.nextPageToken || ''
    if (!pageToken) break
  }

  ctx.byEmail = map
  return map
}

/* Groupes Gmail existants (nom → identifiant). */
async function listGoogleGroups(ctx: SyncContext) {
  if (ctx.googleGroups) return ctx.googleGroups
  const map = new Map<string, string>()
  let pageToken = ''

  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({ pageSize: '1000', groupFields: 'name,groupType' })
    if (pageToken) query.set('pageToken', pageToken)
    const data = await people<any>(ctx.token, `/contactGroups?${query}`)
    for (const group of data?.contactGroups || []) {
      if (group.groupType === 'USER_CONTACT_GROUP' && group.name) map.set(group.name, group.resourceName)
    }
    pageToken = data?.nextPageToken || ''
    if (!pageToken) break
  }

  ctx.googleGroups = map
  return map
}

/*
 * Groupes de l'année : retrouve (ou crée) chaque groupe demandé
 * et le note dans gipe_google_groups.
 */
async function ensureGroups(admin: Admin, ctx: SyncContext, yearId: string, names: string[]) {
  let known = ctx.yearGroups.get(yearId)

  if (!known) {
    known = new Map()
    const { data, error } = await admin
      .from('gipe_google_groups')
      .select('name, resource_name')
      .eq('school_year_id', yearId)
    if (error) throw new ContactsError(missingSql(error.message))
    for (const row of (data || []) as any[]) known.set(row.name, row.resource_name)
    ctx.yearGroups.set(yearId, known)
  }

  for (const name of names) {
    if (known.has(name)) continue

    const existing = (await listGoogleGroups(ctx)).get(name)
    let resource = existing || null

    if (!resource) {
      let created: any = null
      try {
        created = await people<any>(ctx.token, '/contactGroups', {
          method: 'POST',
          body: { contactGroup: { name } },
        })
      } catch (error) {
        // Créé entre-temps (autre enregistrement en même temps) : on le relit.
        ctx.googleGroups = undefined
        created = { resourceName: (await listGoogleGroups(ctx)).get(name) || null }
        if (!created.resourceName) throw error
      }
      resource = created?.resourceName || null
      if (!resource) throw new ContactsError(`Impossible de créer le groupe « ${name} » dans Gmail.`)
      ctx.googleGroups?.set(name, resource)
    }

    const { error } = await admin
      .from('gipe_google_groups')
      .upsert({ school_year_id: yearId, name, resource_name: resource }, { onConflict: 'school_year_id,name' })
    if (error) throw new ContactsError(missingSql(error.message))

    known.set(name, resource)
  }

  return known
}

function missingSql(message: string) {
  return /gipe_google_groups|google_contact|google_synced_at/.test(message)
    ? 'Lance d’abord migration_contacts_v1.sql dans Supabase.'
    : message
}

/* ------------------------------------------------------------------ */
/* Un adhérent                                                         */
/* ------------------------------------------------------------------ */

export type MembershipForSync = {
  membershipId: string
  yearId: string
  adherent: {
    id: string
    lastName: string
    firstName: string
    email: string
    phone: string
    address: string
    googleContact: string | null
  }
  classNames: string[]
}

export async function loadMembershipForSync(admin: Admin, membershipId: string): Promise<MembershipForSync | null> {
  const { data, error } = await admin
    .from('gipe_memberships')
    .select(`
      id, school_year_id,
      gipe_adherents ( id, last_name, first_name, email, phone, address, google_contact ),
      gipe_membership_children ( classes ( name ) )
    `)
    .eq('id', membershipId)
    .maybeSingle()

  if (error) throw new ContactsError(missingSql(error.message))
  if (!data) return null

  const row = data as any
  const adherent = Array.isArray(row.gipe_adherents) ? row.gipe_adherents[0] : row.gipe_adherents
  if (!adherent) return null

  const classNames = [
    ...new Set(
      ((row.gipe_membership_children || []) as any[])
        .map((link) => (Array.isArray(link.classes) ? link.classes[0] : link.classes)?.name)
        .filter((name: unknown): name is string => Boolean(name) && String(name).trim().toUpperCase() !== 'TEST')
        .map((name: string) => name.trim())
    ),
  ].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))

  return {
    membershipId: row.id,
    yearId: row.school_year_id,
    adherent: {
      id: adherent.id,
      lastName: String(adherent.last_name || '').trim(),
      firstName: String(adherent.first_name || '').trim(),
      email: String(adherent.email || '').trim(),
      phone: String(adherent.phone || '').trim(),
      address: String(adherent.address || '').trim(),
      googleContact: adherent.google_contact || null,
    },
    classNames,
  }
}

/*
 * Crée ou met à jour le contact, puis le range dans les bons groupes.
 * Renvoie l'identifiant du contact Gmail.
 */
export async function syncMembership(admin: Admin, ctx: SyncContext, item: MembershipForSync) {
  try {
    return await syncOnce(admin, ctx, item)
  } catch (error) {
    // Un groupe a été supprimé à la main dans Gmail : on l'oublie et on recommence une fois.
    if (error instanceof ContactsError && error.code === 'GROUP_GONE') {
      return await syncOnce(admin, ctx, item)
    }
    throw error
  }
}

async function forgetGroup(admin: Admin, ctx: SyncContext, yearId: string, resource: string) {
  await admin.from('gipe_google_groups').delete().eq('school_year_id', yearId).eq('resource_name', resource)
  const known = ctx.yearGroups.get(yearId)
  for (const [name, value] of known || []) if (value === resource) known?.delete(name)
  for (const [name, value] of ctx.googleGroups || []) if (value === resource) ctx.googleGroups?.delete(name)
}

/*
 * Ajout dans un groupe. Un groupe ou un contact qui vient d'être créé
 * peut mettre quelques secondes à être visible chez Google : on patiente.
 */
async function addToGroup(admin: Admin, ctx: SyncContext, yearId: string, group: string, resourceName: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const done = await people(ctx.token, `/${group}/members:modify`, {
      method: 'POST',
      body: { resourceNamesToAdd: [resourceName] },
      allow404: true,
    })
    if (done !== null) return
    await sleep(1500 * (attempt + 1))
  }

  // Toujours introuvable : le groupe a-t-il été supprimé à la main dans Gmail ?
  const exists = await people(ctx.token, `/${group}?maxMembers=0`, { allow404: true })
  if (exists === null) {
    await forgetGroup(admin, ctx, yearId, group)
    throw new ContactsError('Groupe supprimé dans Gmail.', 'GROUP_GONE')
  }

  throw new ContactsError('Google n’a pas encore pris en compte ce contact : clique de nouveau sur « Envoyer vers Gmail » dans une minute.', 'BUSY')
}

async function syncOnce(admin: Admin, ctx: SyncContext, item: MembershipForSync) {
  const { adherent } = item
  const wantedNames = [ALL_MEMBERS_GROUP, ...item.classNames.map(classGroupName)]
  const yearGroups = await ensureGroups(admin, ctx, item.yearId, wantedNames)
  const wanted = new Set(wantedNames.map((name) => yearGroups.get(name) as string))
  const managed = new Set(yearGroups.values())

  const nameField = [{ givenName: adherent.firstName, familyName: adherent.lastName.toUpperCase() }]

  // 1. Contact déjà relié à la fiche ?
  let person: Person | null = null
  if (adherent.googleContact && /^people\/[\w-]+$/.test(adherent.googleContact)) {
    person = await people<Person>(ctx.token, `/${adherent.googleContact}?personFields=${PERSON_FIELDS}`, { allow404: true })
    if (person?.metadata?.deleted) person = null
  }

  // 2. Sinon, un contact existant avec la même adresse e-mail ?
  if (!person && adherent.email) {
    const resource = (await contactsByEmail(ctx)).get(lower(adherent.email))
    if (resource) {
      person = await people<Person>(ctx.token, `/${resource}?personFields=${PERSON_FIELDS}`, { allow404: true })
    }
  }

  let resourceName: string
  let current = new Set<string>()

  if (!person) {
    // 3. Nouveau contact (les groupes sont ajoutés juste après).
    const created = await people<Person>(ctx.token, `/people:createContact?personFields=memberships`, {
      method: 'POST',
      body: {
        names: nameField,
        ...(adherent.email ? { emailAddresses: [{ value: adherent.email, type: 'home' }] } : {}),
        ...(adherent.phone ? { phoneNumbers: [{ value: adherent.phone, type: 'mobile' }] } : {}),
        ...(adherent.address ? { addresses: [{ streetAddress: adherent.address, type: 'home' }] } : {}),
      },
    })
    resourceName = created?.resourceName as string
    if (!resourceName) throw new ContactsError('Google n’a pas créé le contact.')
    if (adherent.email) ctx.byEmail?.set(lower(adherent.email), resourceName)

    // Noté tout de suite sur la fiche : même si la suite échoue,
    // le prochain envoi réutilisera ce contact (jamais de doublon).
    await admin.from('gipe_adherents').update({ google_contact: resourceName }).eq('id', adherent.id)
    adherent.googleContact = resourceName

    for (const m of created?.memberships || []) {
      const group = m.contactGroupMembership?.contactGroupResourceName
      if (group) current.add(group)
    }
  } else {
    resourceName = person.resourceName
    for (const m of person.memberships || []) {
      const group = m.contactGroupMembership?.contactGroupResourceName
      if (group) current.add(group)
    }

    // Mise à jour : nom remplacé, e-mail / téléphone / adresse ajoutés s'ils manquent.
    const emails = [...(person.emailAddresses || [])]
    const phones = [...(person.phoneNumbers || [])]
    const addresses = [...(person.addresses || [])]
    let changed = false

    const name = person.names?.[0]
    if (lower(name?.givenName) !== lower(adherent.firstName) || lower(name?.familyName) !== lower(adherent.lastName)) {
      changed = true
    }
    if (adherent.email && !emails.some((e) => lower(e.value) === lower(adherent.email))) {
      emails.unshift({ value: adherent.email, type: 'home' })
      changed = true
    }
    if (adherent.phone && !phones.some((p) => digits(p.value) === digits(adherent.phone))) {
      phones.unshift({ value: adherent.phone, type: 'mobile' })
      changed = true
    }
    if (
      adherent.address &&
      !addresses.some((a) => simple(a.formattedValue || a.streetAddress).includes(simple(adherent.address)))
    ) {
      addresses.unshift({ streetAddress: adherent.address, type: 'home' })
      changed = true
    }

    if (changed) {
      await people(ctx.token, `/${resourceName}:updateContact?updatePersonFields=names,emailAddresses,phoneNumbers,addresses`, {
        method: 'PATCH',
        body: {
          etag: person.etag,
          names: nameField,
          emailAddresses: emails,
          phoneNumbers: phones,
          addresses,
        },
      })
    }
  }

  // 4. Groupes : ajouter ce qui manque, retirer les groupes GIPE de l'année qui ne s'appliquent plus.
  if (adherent.googleContact !== resourceName) {
    await admin.from('gipe_adherents').update({ google_contact: resourceName }).eq('id', adherent.id)
    adherent.googleContact = resourceName
  }

  for (const group of wanted) {
    if (!current.has(group)) {
      await addToGroup(admin, ctx, item.yearId, group, resourceName)
    }
  }
  for (const group of current) {
    if (managed.has(group) && !wanted.has(group)) {
      await people(ctx.token, `/${group}/members:modify`, {
        method: 'POST',
        body: { resourceNamesToRemove: [resourceName] },
        allow404: true,
      })
    }
  }

  // 5. Mémoire : le contact de la fiche + la date d'envoi.
  if (adherent.googleContact !== resourceName) {
    await admin.from('gipe_adherents').update({ google_contact: resourceName }).eq('id', adherent.id)
  }
  await admin.from('gipe_memberships').update({ google_synced_at: new Date().toISOString() }).eq('id', item.membershipId)

  return resourceName
}

/*
 * Après l'enregistrement d'un adhérent : envoi vers Gmail.
 * Ne bloque jamais l'enregistrement : en cas d'erreur, l'adhésion
 * reste « à envoyer » et partira avec « Synchroniser Gmail ».
 */
export async function syncMembershipQuietly(membershipId: string | null | undefined) {
  if (membershipId) await syncMembershipsQuietly([membershipId])
}

export async function syncMembershipsQuietly(membershipIds: string[]) {
  if (membershipIds.length === 0) return
  const admin = createAdminClient()

  // « À envoyer » d'abord : si Google échoue, elles partiront avec « Synchroniser ».
  await admin.from('gipe_memberships').update({ google_synced_at: null }).in('id', membershipIds)

  let ctx: SyncContext
  try {
    ctx = newContext(await getContactsToken())
  } catch (error) {
    console.error('Contacts Gmail non mis à jour :', error instanceof Error ? error.message : error)
    return
  }

  // Une à une : Google demande des modifications successives, pas simultanées.
  for (const id of membershipIds) {
    try {
      const item = await loadMembershipForSync(admin, id)
      if (item) await syncMembership(admin, ctx, item)
    } catch (error) {
      console.error('Contact Gmail non mis à jour :', error instanceof Error ? error.message : error)
    }
  }
}

/* ------------------------------------------------------------------ */
/* Clôture : suppression des groupes de l'année                        */
/* ------------------------------------------------------------------ */

export async function deleteYearGroups(admin: Admin, yearId: string) {
  const { data, error } = await admin
    .from('gipe_google_groups')
    .select('id, name, resource_name')
    .eq('school_year_id', yearId)

  if (error) {
    // SQL pas lancé : aucun groupe n'a jamais été créé.
    if (/gipe_google_groups/.test(error.message)) return { deleted: 0 }
    throw new ContactsError(error.message)
  }

  const rows = (data || []) as any[]
  if (rows.length === 0) return { deleted: 0 }

  const token = await getContactsToken()
  let deleted = 0

  for (const row of rows) {
    // deleteContacts=false : les contacts restent dans Gmail.
    await people(token, `/${row.resource_name}?deleteContacts=false`, { method: 'DELETE', allow404: true })
    await admin.from('gipe_google_groups').delete().eq('id', row.id)
    deleted++
  }

  return { deleted }
}
