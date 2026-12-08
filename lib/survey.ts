/*
 * QUESTIONNAIRE DE PRÉPARATION DES CONSEILS DE CLASSE
 *
 * Fichier « pur » (pas de base de données) : modèle de questions,
 * contrôle des réponses, synthèse par classe.
 * (L'e-mail aux parents du conseil est dans lib/survey-email.ts.)
 */

export type QuestionType =
  | 'student' // Nom et prénom de l'élève (obligatoire, une seule fois)
  | 'class' // Classe (liste des classes de l'année, une seule fois)
  | 'single' // Choix unique
  | 'short' // Réponse courte
  | 'long' // Réponse longue
  | 'phone' // Téléphone (parents à rappeler)
  | 'email' // E-mail du parent
  | 'info' // Simple texte (avec lien éventuel), pas une question

export type Question = {
  id: string
  section: string
  label: string
  help?: string
  type: QuestionType
  options?: string[]
  required?: boolean
  // Apparaît dans la synthèse envoyée aux parents du conseil
  summary?: boolean
  // Affichée seulement si une autre question a cette réponse
  showIf?: { question: string; equals: string } | null
  link?: string
}

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: 'single', label: 'Choix unique' },
  { value: 'short', label: 'Réponse courte' },
  { value: 'long', label: 'Réponse longue' },
  { value: 'phone', label: 'Téléphone (à rappeler)' },
  { value: 'email', label: 'E-mail' },
  { value: 'info', label: 'Texte / lien (pas une question)' },
  { value: 'student', label: 'Nom de l’élève' },
  { value: 'class', label: 'Classe' },
]

export const HELLOASSO_URL =
  'https://www.helloasso.com/associations/groupement-independant-de-parents-d-eleves-du-college-de-villemandeur'

/* ------------------------------------------------------------------ */
/* Modèle : le Google Form « Préparation conseil de classe »           */
/* ------------------------------------------------------------------ */

export const DEFAULT_INTRO = `Chers parents,

À l'approche des conseils de classe, vos délégués de parents d'élèves souhaitent recueillir votre ressenti concernant la scolarité et le bien-être de votre enfant au collège. Vos réponses nous permettent de préparer un conseil constructif et de faire remonter les préoccupations collectives.

Confidentialité : les informations d'identification (nom de l'élève, e-mail) sont strictement réservées aux délégués de parents pour assurer le suivi. Toutes les remarques portées lors du conseil de classe sont présentées de manière totalement anonyme et globale. Aucun nom de famille ni situation individuelle n'est mentionné en séance plénière.

Situations individuelles : le conseil de classe traite exclusivement de la vie de classe collective et du bilan pédagogique général. Si vous rencontrez une difficulté personnelle ou spécifique concernant votre enfant, nous vous invitons à prendre rendez-vous directement avec le professeur principal, l'enseignant concerné ou la direction de l'établissement.

Merci pour votre confiance et votre participation !`

export function defaultQuestions(): Question[] {
  return [
    { id: 'eleve', section: 'Identification de l’élève', label: 'Nom et prénom de l’élève', type: 'student', required: true, summary: false },
    { id: 'classe', section: 'Identification de l’élève', label: 'Classe', type: 'class', required: true, summary: false },
    { id: 'email', section: 'Identification de l’élève', label: 'Votre adresse e-mail (facultatif)', type: 'email', required: false, summary: false },

    {
      id: 'devoirs',
      section: 'Travail personnel & Rythme',
      label: 'Comment jugez-vous la charge de devoirs à la maison ?',
      type: 'single',
      options: ['Adaptée', 'Trop lourde / excessive', 'Trop légère', 'Très variable d’une semaine à l’autre'],
      required: true,
      summary: true,
    },
    {
      id: 'travail',
      section: 'Travail personnel & Rythme',
      label: 'Comment évaluez-vous le travail de votre enfant à la maison ?',
      type: 'single',
      options: ['Très régulier', 'Assez régulier', 'Irrégulier', 'Difficile à évaluer'],
      required: true,
      summary: true,
    },
    {
      id: 'matieres',
      section: 'Travail personnel & Rythme',
      label: 'Y a-t-il des matières dans lesquelles votre enfant rencontre des difficultés particulières ?',
      help: 'Précisez les disciplines et brièvement le type de difficulté rencontrée.',
      type: 'long',
      summary: true,
    },

    {
      id: 'suivi',
      section: 'Suivi & Outils de communication',
      label: 'Le suivi de la scolarité au quotidien (Pronote, carnet de correspondance, cahier de textes)',
      type: 'single',
      options: [
        'Fluide, les informations et devoirs sont clairs',
        'Globalement satisfaisant, avec quelques oublis ou retards de saisie ponctuels',
        'Difficile (manque de visibilité sur les devoirs, notes ou retards)',
        'Non concerné / Ne se prononce pas',
      ],
      required: true,
      summary: true,
    },
    {
      id: 'suivi_precision',
      section: 'Suivi & Outils de communication',
      label: 'Souhaitez-vous préciser un point concernant les outils ou le suivi ?',
      type: 'long',
      summary: true,
    },

    {
      id: 'bien_etre',
      section: 'Vie de classe & Climat scolaire',
      label: 'Comment percevez-vous le bien-être de votre enfant au collège ?',
      type: 'single',
      options: ['Très bon', 'Bon', 'Moyen', 'Préoccupant'],
      required: true,
      summary: true,
    },
    {
      id: 'bien_etre_precision',
      section: 'Vie de classe & Climat scolaire',
      label: 'Souhaitez-vous préciser votre réponse sur le bien-être ?',
      type: 'long',
      summary: true,
    },
    {
      id: 'classe_remarques',
      section: 'Vie de classe & Climat scolaire',
      label: 'Avez-vous des remarques concernant la classe dans son ensemble ?',
      help: 'Ambiance générale, climat de travail, relations entre élèves.',
      type: 'long',
      summary: true,
    },

    {
      id: 'telephone',
      section: 'Contact & Association',
      label:
        'Si vous souhaitez être contacté(e) par vos délégués après le conseil de classe, merci d’indiquer votre numéro de téléphone.',
      type: 'phone',
      summary: true,
    },
    {
      id: 'adherent',
      section: 'Contact & Association',
      label: 'Pour nos statistiques, êtes-vous adhérent(e) à l’association GIPE du collège ?',
      type: 'single',
      options: ['Oui', 'Non'],
      required: true,
      summary: false,
    },
    {
      id: 'adherer',
      section: 'Rejoindre le GIPE',
      label: 'Souhaitez-vous adhérer ?',
      type: 'single',
      options: ['Oui', 'Non'],
      required: true,
      summary: false,
      showIf: { question: 'adherent', equals: 'Non' },
    },
    {
      id: 'lien_adhesion',
      section: 'Rejoindre le GIPE',
      label: 'Merci ! Vous pouvez adhérer en ligne en quelques minutes :',
      type: 'info',
      link: HELLOASSO_URL,
      summary: false,
      showIf: { question: 'adherer', equals: 'Oui' },
    },
  ]
}

// Questionnaire vierge : une classe (facultative, on peut la supprimer) et une question libre.
export function blankQuestions(): Question[] {
  return [
    { id: 'classe', section: '', label: 'Classe de votre enfant', type: 'class', required: true, summary: false },
    { id: 'avis', section: '', label: 'Votre avis', type: 'long', required: false, summary: true },
  ]
}

/* ------------------------------------------------------------------ */
/* Contrôle des questions (éditeur)                                    */
/* ------------------------------------------------------------------ */

const TYPES = new Set(QUESTION_TYPES.map((t) => t.value))
const clean = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function normalizeQuestions(input: unknown): { questions: Question[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Le questionnaire doit contenir au moins une question.' }
  if (input.length > 60) return { error: '60 questions au maximum.' }

  const questions: Question[] = []
  const ids = new Set<string>()

  for (const [index, raw] of input.entries()) {
    const item = (raw || {}) as Record<string, unknown>
    const type = String(item.type) as QuestionType
    if (!TYPES.has(type)) return { error: `Question ${index + 1} : type inconnu.` }

    let id = clean(item.id, 40).replace(/[^a-z0-9_]/gi, '_') || `q${index + 1}`
    while (ids.has(id)) id = `${id}_${index + 1}`
    ids.add(id)

    const label = clean(item.label, 400)
    if (!label) return { error: `Question ${index + 1} : l’intitulé est vide.` }

    const question: Question = {
      id,
      section: clean(item.section, 120),
      label,
      type,
      required: type === 'student' || type === 'class' ? true : type === 'info' ? false : Boolean(item.required),
      summary: type === 'student' || type === 'class' || type === 'info' ? false : item.summary !== false,
    }

    const help = clean(item.help, 400)
    if (help) question.help = help

    if (type === 'single') {
      const options = (Array.isArray(item.options) ? item.options : [])
        .map((option) => clean(option, 160))
        .filter(Boolean)
      const unique = [...new Set(options)]
      if (unique.length < 2) return { error: `« ${label} » : il faut au moins 2 réponses possibles.` }
      if (unique.length > 12) return { error: `« ${label} » : 12 réponses possibles au maximum.` }
      question.options = unique
    }

    if (type === 'info') {
      const link = clean(item.link, 500)
      if (link) {
        if (!/^https:\/\//i.test(link)) return { error: `« ${label} » : le lien doit commencer par https://` }
        question.link = link
      }
    }

    const showIf = item.showIf as { question?: unknown; equals?: unknown } | null | undefined
    if (showIf && showIf.question && showIf.equals) {
      question.showIf = { question: clean(showIf.question, 40), equals: clean(showIf.equals, 160) }
    }

    questions.push(question)
  }

  // « Nom de l'élève » et « Classe » : facultatives (ex. sondage cantine), mais une seule fois.
  if (questions.filter((q) => q.type === 'student').length > 1) {
    return { error: 'Une seule question « Nom de l’élève » par questionnaire.' }
  }
  if (questions.filter((q) => q.type === 'class').length > 1) {
    return { error: 'Une seule question « Classe » par questionnaire.' }
  }
  if (!questions.some((q) => q.type !== 'info')) {
    return { error: 'Le questionnaire doit contenir au moins une vraie question.' }
  }

  // Conditions : seulement vers une question à choix unique placée AVANT.
  for (const [index, question] of questions.entries()) {
    if (!question.showIf) continue
    const target = questions.slice(0, index).find((q) => q.id === question.showIf!.question)
    if (!target || target.type !== 'single' || !target.options?.includes(question.showIf.equals)) {
      delete question.showIf
    }
  }

  return { questions }
}

/* ------------------------------------------------------------------ */
/* Réponse d'un parent                                                 */
/* ------------------------------------------------------------------ */

export function isVisible(question: Question, answers: Record<string, string>) {
  if (!question.showIf) return true
  return answers[question.showIf.question] === question.showIf.equals
}

const MAX_ANSWER = 3000

export function validateSubmission(
  questions: Question[],
  rawAnswers: unknown,
  classes: { id: string; name: string }[]
):
  | { answers: Record<string, string>; classId: string | null; className: string | null; studentName: string | null }
  | { error: string } {
  const input = (rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {}) as Record<string, unknown>
  const answers: Record<string, string> = {}
  let classId = ''
  let className = ''
  let studentName = ''

  for (const question of questions) {
    if (question.type === 'info') continue
    if (!isVisible(question, answers)) continue

    const value = String(input[question.id] ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_ANSWER)

    if (!value) {
      if (question.required) return { error: `Merci de répondre à : « ${question.label} »` }
      continue
    }

    if (question.type === 'single' && !question.options?.includes(value)) {
      return { error: `Réponse non valable pour : « ${question.label} »` }
    }

    if (question.type === 'class') {
      const found = classes.find((c) => c.id === value)
      if (!found) return { error: 'Choisis la classe dans la liste.' }
      classId = found.id
      className = found.name
      answers[question.id] = found.name
      continue
    }

    if (question.type === 'phone') {
      const digits = value.replace(/\D/g, '')
      if (digits.length < 9 || digits.length > 15) return { error: 'Le numéro de téléphone semble incomplet.' }
    }

    if (question.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      return { error: 'L’adresse e-mail n’est pas valable.' }
    }

    if (question.type === 'student') studentName = value.replace(/\s+/g, ' ').slice(0, 120)

    answers[question.id] = question.type === 'long' ? value : value.replace(/\s+/g, ' ')
  }

  if (questions.some((q) => q.type === 'class') && !classId) return { error: 'Choisis la classe dans la liste.' }
  if (questions.some((q) => q.type === 'student') && !studentName) return { error: 'Indique le nom et le prénom de l’élève.' }

  return { answers, classId: classId || null, className: className || null, studentName: studentName || null }
}

/* ------------------------------------------------------------------ */
/* Synthèse d'une classe                                               */
/* ------------------------------------------------------------------ */

export type ResponseRow = { studentName: string | null; answers: Record<string, string>; createdAt: string }

export type Synthesis = {
  count: number
  choices: { label: string; total: number; options: { label: string; count: number; percent: number }[] }[]
  texts: { label: string; items: { student: string; text: string }[] }[]
  callbacks: { student: string; phone: string; email: string | null }[]
}

export function buildSynthesis(questions: Question[], responses: ResponseRow[]): Synthesis {
  const emailQuestion = questions.find((q) => q.type === 'email')

  const choices = questions
    .filter((q) => q.type === 'single' && q.summary)
    .map((q) => {
      const answered = responses.filter((r) => r.answers[q.id])
      return {
        label: q.label,
        total: answered.length,
        options: (q.options || []).map((option) => {
          const count = answered.filter((r) => r.answers[q.id] === option).length
          return { label: option, count, percent: answered.length ? Math.round((count / answered.length) * 100) : 0 }
        }),
      }
    })
    .filter((c) => c.total > 0)

  const texts = questions
    .filter((q) => (q.type === 'short' || q.type === 'long') && q.summary)
    .map((q) => ({
      label: q.label,
      items: responses
        .filter((r) => r.answers[q.id])
        .map((r) => ({ student: r.studentName || '—', text: r.answers[q.id] })),
    }))
    .filter((t) => t.items.length > 0)

  const phoneQuestions = questions.filter((q) => q.type === 'phone' && q.summary)
  const callbacks = responses.flatMap((r) =>
    phoneQuestions
      .filter((q) => r.answers[q.id])
      .map((q) => ({
        student: r.studentName || '—',
        phone: r.answers[q.id],
        email: emailQuestion ? r.answers[emailQuestion.id] || null : null,
      }))
  )

  return { count: responses.length, choices, texts, callbacks }
}

/* ------------------------------------------------------------------ */
/* Dates d'ouverture (heure de Paris)                                  */
/* ------------------------------------------------------------------ */

export type SurveyState = 'draft' | 'scheduled' | 'open' | 'ended' | 'closed'

// Date du jour à Paris, au format AAAA-MM-JJ.
export function parisToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)
}

/*
 * État réel du questionnaire :
 * - brouillon / fermé : choisi à la main ;
 * - ouvert : les parents répondent du jour de début au jour de fin inclus.
 */
export function surveyState(
  survey: { status: string; starts_on?: string | null; ends_on?: string | null },
  today = parisToday()
): SurveyState {
  if (survey.status === 'draft') return 'draft'
  if (survey.status === 'closed') return 'closed'
  if (survey.starts_on && today < survey.starts_on) return 'scheduled'
  if (survey.ends_on && today > survey.ends_on) return 'ended'
  return 'open'
}

export function frenchDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const [y, m, d] = value.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// Contrôle « début / fin » envoyés par l'écran. undefined = pas touché.
export function checkDates(startsOn: unknown, endsOn: unknown):
  | { startsOn?: string | null; endsOn?: string | null }
  | { error: string } {
  const read = (value: unknown) => {
    if (value === undefined) return undefined
    const text = String(value ?? '').trim()
    if (!text) return null
    return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : 'invalid'
  }
  const s = read(startsOn)
  const e = read(endsOn)
  if (s === 'invalid' || e === 'invalid') return { error: 'Date non valable.' }
  if (s && e && e < s) return { error: 'La date de fin doit être après la date de début.' }
  return { startsOn: s, endsOn: e }
}

/* ------------------------------------------------------------------ */
/* Date du conseil de classe                                           */
/* ------------------------------------------------------------------ */

// « jeudi 10 décembre 2026 à 17 h 30 » (date AAAA-MM-JJ, heure HH:MM)
export function councilLabel(date: string | null | undefined, time: string | null | undefined) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const t = String(time || '').match(/^(\d{1,2}):(\d{2})/)
  if (!t) return day
  return `${day} à ${Number(t[1])} h ${t[2]}`
}
