import { emailLayout, escapeHtml, REPLY_TO } from '@/lib/email'
import type { Synthesis } from '@/lib/survey'

/* ------------------------------------------------------------------ */
/* E-mail aux parents qui vont au conseil                              */
/* ------------------------------------------------------------------ */

export function conseilEmail(input: {
  firstName: string | null
  className: string
  surveyTitle: string | null
  code: string | null
  appUrl: string
  synthesis: Synthesis | null
  // Toutes les classes ensemble, pour comparer (null = pas de comparaison)
  college?: Synthesis | null
  schoolYear: string
}) {
  const s = input.synthesis
  const greeting = input.firstName ? `Bonjour ${input.firstName},` : 'Bonjour,'
  const h = escapeHtml

  const htmlParts: string[] = []
  const textParts: string[] = []

  htmlParts.push(`<p style="margin:0 0 14px;">${h(greeting)}</p>`)
  htmlParts.push(
    `<p style="margin:0 0 14px;">Merci de représenter les parents au conseil de classe de la <strong>${h(input.className)}</strong>. Voici de quoi le préparer.</p>`
  )
  textParts.push(greeting, '', `Merci de représenter les parents au conseil de classe de la ${input.className}. Voici de quoi le préparer.`, '')

  // Code + application
  htmlParts.push(`<div style="margin:0 0 18px;padding:14px 16px;border:1px solid #eadfd5;border-radius:10px;background:#fff8f0;">
    <div style="font-size:13px;color:#756a67;">Application des conseils de classe</div>
    <div style="margin:4px 0;"><a href="${h(input.appUrl)}" style="color:#8f211c;font-weight:bold;">${h(input.appUrl)}</a></div>
    <div style="font-size:13px;color:#756a67;margin-top:8px;">Code de la classe ${h(input.className)}</div>
    <div style="font-size:24px;font-weight:bold;letter-spacing:3px;">${h(input.code || 'pas encore de code : demandez-le au GIPE')}</div>
  </div>`)
  textParts.push(`Application des conseils : ${input.appUrl}`, `Code de la classe ${input.className} : ${input.code || 'pas encore de code (demandez-le au GIPE)'}`, '')

  if (!s || s.count === 0) {
    htmlParts.push(
      `<p style="margin:0 0 14px;">Aucun parent de la classe n’a encore répondu au questionnaire${input.surveyTitle ? ` « ${h(input.surveyTitle)} »` : ''}.</p>`
    )
    textParts.push(`Aucun parent de la classe n'a encore répondu au questionnaire.`, '')
  } else {
    htmlParts.push(
      `<h2 style="font-size:17px;margin:22px 0 6px;">Questionnaire des parents</h2><p style="margin:0 0 14px;color:#756a67;font-size:13px;">${h(
        input.surveyTitle || ''
      )} — <strong>${s.count}</strong> réponse${s.count > 1 ? 's' : ''} pour la classe.</p>`
    )
    textParts.push(`QUESTIONNAIRE DES PARENTS — ${input.surveyTitle || ''} — ${s.count} réponse(s)`, '')

    // Comparaison avec tout le collège : seulement si d'autres classes ont répondu.
    const college = input.college && input.college.count > s.count ? input.college : null
    if (college) {
      htmlParts.push(
        `<p style="margin:0 0 10px;color:#756a67;font-size:13px;">Entre parenthèses, en gris : le résultat de <strong>tout le collège</strong> (${college.count} réponses), pour comparer.</p>`
      )
      textParts.push(`Entre parenthèses : le résultat de tout le collège (${college.count} réponses), pour comparer.`, '')
    }

    for (const choice of s.choices) {
      const all = college?.choices.find((c) => c.label === choice.label)
      const collegePercent = (label: string) => all?.options.find((o) => o.label === label)?.percent
      htmlParts.push(`<p style="margin:14px 0 6px;font-weight:bold;">${h(choice.label)}</p>`)
      htmlParts.push(
        `<table style="width:100%;border-collapse:collapse;font-size:14px;">${choice.options
          .map((o) => {
            const ref = collegePercent(o.label)
            return `<tr>
              <td style="padding:3px 0;width:auto;">${h(o.label)}</td>
              <td style="padding:3px 0 3px 10px;width:150px;">
                <div style="background:#f3ede6;border-radius:4px;height:10px;"><div style="background:#8f211c;border-radius:4px;height:10px;width:${o.percent}%;"></div></div>
              </td>
              <td style="padding:3px 0 3px 10px;width:90px;text-align:right;white-space:nowrap;"><strong>${o.percent} %</strong> (${o.count})</td>
              ${ref === undefined ? '' : `<td style="padding:3px 0 3px 10px;width:100px;text-align:right;white-space:nowrap;color:#8a7f7c;font-size:13px;">(collège : ${ref} %)</td>`}
            </tr>`
          })
          .join('')}</table>`
      )
      textParts.push(
        choice.label,
        ...choice.options.map((o) => {
          const ref = collegePercent(o.label)
          return `  - ${o.label} : ${o.percent} % (${o.count})${ref === undefined ? '' : ` — collège : ${ref} %`}`
        }),
        ''
      )
    }

    for (const block of s.texts) {
      htmlParts.push(`<p style="margin:18px 0 6px;font-weight:bold;">${h(block.label)}</p>`)
      htmlParts.push(
        `<ul style="margin:0 0 10px;padding-left:18px;">${block.items
          .map((item) => `<li style="margin:0 0 6px;"><em>${h(item.student)}</em> : ${h(item.text).replace(/\n/g, '<br>')}</li>`)
          .join('')}</ul>`
      )
      textParts.push(block.label.toUpperCase(), ...block.items.map((item) => `  - ${item.student} : ${item.text}`), '')
    }

    if (s.callbacks.length > 0) {
      htmlParts.push(`<h2 style="font-size:17px;margin:22px 0 6px;">Parents à rappeler après le conseil</h2>`)
      htmlParts.push(
        `<ul style="margin:0 0 10px;padding-left:18px;">${s.callbacks
          .map(
            (c) =>
              `<li style="margin:0 0 6px;">Parent de <strong>${h(c.student)}</strong> : ${h(c.phone)}${c.email ? ` — ${h(c.email)}` : ''}</li>`
          )
          .join('')}</ul>`
      )
      textParts.push('PARENTS À RAPPELER', ...s.callbacks.map((c) => `  - Parent de ${c.student} : ${c.phone}${c.email ? ` — ${c.email}` : ''}`), '')
    }
  }

  htmlParts.push(
    `<p style="margin:18px 0 0;padding:12px 14px;border-radius:10px;background:#fff4e0;color:#8a5200;font-size:13px;">Rappel : les noms des élèves vous sont confiés pour le suivi. En séance, les remarques sont présentées de façon anonyme et globale.</p>`
  )
  textParts.push(`Rappel : les noms des élèves vous sont confiés pour le suivi. En séance, les remarques sont présentées de façon anonyme et globale.`, '', '—', 'GIPE Villemandeur', `Répondre à ce message : ${REPLY_TO}`)

  return {
    subject: `Conseil de classe ${input.className} : code et remarques des parents`,
    html: emailLayout(
      htmlParts.join('\n'),
      `Vous recevez cet e-mail car vous représentez les parents au conseil de classe de la ${h(input.className)} (${h(input.schoolYear)}). Pour nous écrire, répondez simplement à ce message.`
    ),
    text: textParts.join('\n'),
  }
}
