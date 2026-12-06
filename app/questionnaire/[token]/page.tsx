'use client';

import { FormEvent, use, useEffect, useMemo, useState } from 'react';

/*
 * QUESTIONNAIRE DES PARENTS (page publique, sans compte)
 * Adresse : /questionnaire/<lien>
 */

type Question = {
  id: string;
  section: string;
  label: string;
  help?: string;
  type: 'student' | 'class' | 'single' | 'short' | 'long' | 'phone' | 'email' | 'info';
  options?: string[];
  required?: boolean;
  showIf?: { question: string; equals: string } | null;
  link?: string;
};

type Survey = {
  title: string;
  intro: string;
  questions: Question[];
  classes: { id: string; name: string }[];
};

function visible(question: Question, answers: Record<string, string>) {
  if (!question.showIf) return true;
  return answers[question.showIf.question] === question.showIf.equals;
}

export default function QuestionnairePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);

  const [survey, setSurvey] = useState<Survey | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'closed' | 'error' | 'sent'>('loading');
  const [message, setMessage] = useState('');
  const [closedText, setClosedText] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [trap, setTrap] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    fetch(`/api/questionnaire/public?t=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || 'Questionnaire introuvable.');
        if (data.closed) {
          setMessage(data.title || '');
          setClosedText(data.message || 'Ce questionnaire est fermé pour le moment. Merci de votre intérêt !');
          setState('closed');
          return;
        }
        setSurvey(data);
        setState('ready');
      })
      .catch((error) => {
        setMessage(error instanceof Error ? error.message : 'Questionnaire introuvable.');
        setState('error');
      });
  }, [token]);

  // Questions regroupées par section (dans l'ordre).
  const sections = useMemo(() => {
    const groups: { title: string; questions: Question[] }[] = [];
    for (const question of survey?.questions || []) {
      const last = groups[groups.length - 1];
      if (last && last.title === question.section) last.questions.push(question);
      else groups.push({ title: question.section, questions: [question] });
    }
    return groups;
  }, [survey]);

  function setAnswer(id: string, value: string) {
    setAnswers((current) => ({ ...current, [id]: value }));
    setFormError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!survey || sending) return;
    setFormError('');

    for (const question of survey.questions) {
      if (question.type === 'info' || !visible(question, answers)) continue;
      if (question.required && !String(answers[question.id] || '').trim()) {
        setFormError(`Merci de répondre à : « ${question.label} »`);
        document.getElementById(`q-${question.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }

    // On n'envoie que les réponses des questions affichées.
    const shown: Record<string, string> = {};
    for (const question of survey.questions) {
      if (question.type !== 'info' && visible(question, answers) && answers[question.id]) {
        shown[question.id] = answers[question.id];
      }
    }

    setSending(true);
    try {
      const response = await fetch('/api/questionnaire/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, answers: shown, site: trap }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Votre réponse n’a pas pu être enregistrée.');
      setState('sent');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Votre réponse n’a pas pu être enregistrée.');
    } finally {
      setSending(false);
    }
  }

  const joinLink = survey?.questions.find((q) => q.type === 'info' && q.link && visible(q, answers));

  return (
    <div className="qp">
      <header className="qp-header">
        <img src="/images/Logo GIPE.png" alt="Logo GIPE Villemandeur" />
        <div>
          <strong>GIPE Villemandeur</strong>
          <span>Parents d’élèves du collège Lucie Aubrac</span>
        </div>
      </header>

      <main className="qp-main">
        {state === 'loading' && <p className="qp-muted">Chargement du questionnaire…</p>}

        {state === 'error' && (
          <section className="qp-card">
            <h1>Questionnaire indisponible</h1>
            <p>{message}</p>
          </section>
        )}

        {state === 'closed' && (
          <section className="qp-card">
            <h1>{message || 'Questionnaire'}</h1>
            <p>{closedText}</p>
          </section>
        )}

        {state === 'sent' && (
          <section className="qp-card qp-thanks">
            <div className="qp-check">✓</div>
            <h1>Merci !</h1>
            <p>
              Votre réponse a bien été enregistrée.
              {survey?.questions.some((q) => q.type === 'class') ? ' Elle sera transmise aux parents délégués de la classe.' : ''}
            </p>
            {joinLink?.link && (
              <p>
                Pour adhérer au GIPE :{' '}
                <a href={joinLink.link} target="_blank" rel="noopener noreferrer">
                  adhérer en ligne
                </a>
              </p>
            )}
            <button type="button" className="qp-button qp-secondary" onClick={() => { setAnswers({}); setState('ready'); }}>
              Répondre pour un autre enfant
            </button>
          </section>
        )}

        {state === 'ready' && survey && (
          <form onSubmit={submit} noValidate>
            <section className="qp-card qp-intro">
              <h1>{survey.title}</h1>
              {survey.intro
                .split(/\n{2,}/)
                .filter(Boolean)
                .map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              <p className="qp-required-note">* Réponse obligatoire</p>
            </section>

            {sections.map((section, sectionIndex) => {
              const shown = section.questions.filter((q) => visible(q, answers));
              if (shown.length === 0) return null;
              return (
                <section key={sectionIndex} className="qp-card">
                  {section.title && <h2>{section.title}</h2>}

                  {shown.map((question) => (
                    <div key={question.id} id={`q-${question.id}`} className="qp-question">
                      {question.type === 'info' ? (
                        <div className="qp-info">
                          <p>{question.label}</p>
                          {question.link && (
                            <a className="qp-button" href={question.link} target="_blank" rel="noopener noreferrer">
                              Adhérer en ligne
                            </a>
                          )}
                        </div>
                      ) : (
                        <>
                          <label className="qp-label" htmlFor={`input-${question.id}`}>
                            {question.label}
                            {question.required && <span className="qp-star"> *</span>}
                          </label>
                          {question.help && <p className="qp-help">{question.help}</p>}

                          {question.type === 'single' && (
                            <div className="qp-options" role="radiogroup">
                              {(question.options || []).map((option) => (
                                <label key={option} className={`qp-option ${answers[question.id] === option ? 'is-checked' : ''}`}>
                                  <input
                                    type="radio"
                                    name={question.id}
                                    value={option}
                                    checked={answers[question.id] === option}
                                    onChange={() => setAnswer(question.id, option)}
                                  />
                                  <span>{option}</span>
                                </label>
                              ))}
                            </div>
                          )}

                          {question.type === 'class' && (
                            <select
                              id={`input-${question.id}`}
                              className="qp-input"
                              value={answers[question.id] || ''}
                              onChange={(event) => setAnswer(question.id, event.target.value)}
                            >
                              <option value="">Choisir la classe…</option>
                              {survey.classes.map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                  {cls.name}
                                </option>
                              ))}
                            </select>
                          )}

                          {(question.type === 'student' || question.type === 'short') && (
                            <input
                              id={`input-${question.id}`}
                              className="qp-input"
                              value={answers[question.id] || ''}
                              maxLength={question.type === 'student' ? 120 : 500}
                              autoComplete={question.type === 'student' ? 'off' : undefined}
                              onChange={(event) => setAnswer(question.id, event.target.value)}
                            />
                          )}

                          {question.type === 'phone' && (
                            <input
                              id={`input-${question.id}`}
                              className="qp-input"
                              type="tel"
                              inputMode="tel"
                              autoComplete="tel"
                              value={answers[question.id] || ''}
                              maxLength={25}
                              onChange={(event) => setAnswer(question.id, event.target.value)}
                            />
                          )}

                          {question.type === 'email' && (
                            <input
                              id={`input-${question.id}`}
                              className="qp-input"
                              type="email"
                              inputMode="email"
                              autoComplete="email"
                              value={answers[question.id] || ''}
                              maxLength={200}
                              onChange={(event) => setAnswer(question.id, event.target.value)}
                            />
                          )}

                          {question.type === 'long' && (
                            <textarea
                              id={`input-${question.id}`}
                              className="qp-input qp-textarea"
                              value={answers[question.id] || ''}
                              maxLength={3000}
                              rows={4}
                              onChange={(event) => setAnswer(question.id, event.target.value)}
                            />
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </section>
              );
            })}

            {/* Piège à robots : invisible pour les humains */}
            <input
              className="qp-trap"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={trap}
              onChange={(event) => setTrap(event.target.value)}
              name="site"
            />

            {formError && <div className="qp-error">{formError}</div>}

            <button type="submit" className="qp-button qp-submit" disabled={sending}>
              {sending ? 'Envoi…' : 'Envoyer mes réponses'}
            </button>
          </form>
        )}
      </main>

      <style jsx global>{`
        .qp {
          min-height: 100vh;
          background: #f6ece6;
          color: #241c1b;
          font-family: Arial, Helvetica, sans-serif;
        }
        .qp-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px 16px;
          background: #8f211c;
          color: #fff;
        }
        .qp-header img {
          width: 48px;
          height: 48px;
          object-fit: contain;
          background: #fff;
          border-radius: 10px;
          padding: 3px;
        }
        .qp-header div {
          display: grid;
          gap: 2px;
        }
        .qp-header span {
          font-size: 12px;
          opacity: 0.85;
        }
        .qp-main {
          max-width: 720px;
          margin: 0 auto;
          padding: 18px 16px 48px;
        }
        .qp-card {
          background: #fff;
          border-radius: 14px;
          border: 1px solid #eadfd5;
          padding: 20px;
          margin-bottom: 14px;
        }
        .qp-intro {
          border-top: 8px solid #8f211c;
        }
        .qp-card h1 {
          margin: 0 0 12px;
          font-size: 22px;
          line-height: 1.25;
        }
        .qp-card h2 {
          margin: 0 0 14px;
          font-size: 17px;
          color: #8f211c;
        }
        .qp-card p {
          margin: 0 0 10px;
          line-height: 1.55;
          font-size: 15px;
        }
        .qp-required-note {
          color: #b91c1c;
          font-size: 13px !important;
        }
        .qp-question {
          padding: 12px 0;
          border-top: 1px solid #f1e8e0;
        }
        .qp-card h2 + .qp-question {
          border-top: 0;
          padding-top: 0;
        }
        .qp-label {
          display: block;
          font-weight: 700;
          font-size: 15px;
          line-height: 1.4;
          margin-bottom: 8px;
        }
        .qp-star {
          color: #b91c1c;
        }
        .qp-help {
          margin: -4px 0 8px !important;
          font-size: 13px !important;
          color: #756a67;
          font-style: italic;
        }
        .qp-options {
          display: grid;
          gap: 8px;
        }
        .qp-option {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 11px 12px;
          border: 1px solid #e2d5c8;
          border-radius: 10px;
          cursor: pointer;
          font-size: 15px;
          line-height: 1.35;
        }
        .qp-option.is-checked {
          border-color: #8f211c;
          background: #fff4f2;
        }
        .qp-option input {
          margin-top: 2px;
          accent-color: #8f211c;
          width: 18px;
          height: 18px;
          flex-shrink: 0;
        }
        .qp-input {
          width: 100%;
          box-sizing: border-box;
          padding: 11px 12px;
          border: 1px solid #d9c9bb;
          border-radius: 10px;
          font-size: 16px;
          font-family: inherit;
          background: #fffdf9;
          color: #241c1b;
        }
        .qp-input:focus {
          outline: 2px solid #8f211c;
          outline-offset: 1px;
        }
        .qp-textarea {
          resize: vertical;
          min-height: 96px;
          line-height: 1.45;
        }
        .qp-info {
          padding: 12px;
          border-radius: 10px;
          background: #fff8f0;
        }
        .qp-button {
          display: inline-block;
          border: 0;
          border-radius: 12px;
          padding: 13px 18px;
          background: #8f211c;
          color: #fff !important;
          font-weight: 700;
          font-size: 15px;
          text-decoration: none;
          cursor: pointer;
          font-family: inherit;
        }
        .qp-secondary {
          background: #fff;
          color: #8f211c !important;
          border: 1px solid #d9c9bb;
          margin-top: 8px;
        }
        .qp-submit {
          width: 100%;
          padding: 15px;
          font-size: 16px;
        }
        .qp-submit:disabled {
          opacity: 0.6;
        }
        .qp-error {
          margin-bottom: 12px;
          padding: 12px 14px;
          border-radius: 10px;
          background: #fdecec;
          color: #b91c1c;
          font-size: 14px;
        }
        .qp-thanks {
          text-align: center;
        }
        .qp-check {
          width: 56px;
          height: 56px;
          margin: 4px auto 12px;
          border-radius: 50%;
          background: #e9f7ef;
          color: #176b35;
          font-size: 30px;
          line-height: 56px;
          font-weight: 700;
        }
        .qp-muted {
          color: #756a67;
          text-align: center;
          padding: 40px 0;
        }
        .qp-trap {
          position: absolute;
          left: -10000px;
          width: 1px;
          height: 1px;
          opacity: 0;
        }
      `}</style>
    </div>
  );
}
