'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Mail, Pencil, Send, Users, X } from 'lucide-react';

/*
 * « Gérer les classes » → Parents qui vont aux conseils de classe
 * - 1 ou 2 parents par classe (choisis parmi les volontaires, ou saisis à la main)
 * - bouton « Envoyer remarques + code » : e-mail avec le code de la classe,
 *   le lien de l'application et les remarques des parents (questionnaire).
 */

type Delegate = { position: number; name: string; email: string; phone: string; adherentId: string | null };
type Volunteer = { adherentId: string; name: string; email: string; phone: string; allClasses: boolean };
type ClassRow = {
  id: string;
  name: string;
  hasCode: boolean;
  delegates: Delegate[];
  volunteers: Volunteer[];
  lastSend: { at: string; to: string; responses: number; by: string | null } | null;
};
type Survey = { id: string; title: string; status: 'draft' | 'scheduled' | 'open' | 'ended' | 'closed'; byClass: Record<string, number> };
type Data = {
  schoolYear: string | null;
  appUrl: string;
  emailReady: boolean;
  quota: { limit: number; remaining: number };
  surveys: Survey[];
  classes: ClassRow[];
};
type SendResult = {
  sent: { className: string; to: string[] }[];
  failed: { className: string; to: string; error: string }[];
  skipped: { className: string; reason: string }[];
};

const EMPTY: Delegate = { position: 1, name: '', email: '', phone: '', adherentId: null };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function dateTime(value: string) {
  return new Date(value).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

function withEmail(cls: ClassRow) {
  return cls.delegates.filter((d) => EMAIL_RE.test(d.email || ''));
}

export default function ConseilDelegues({ canEdit, refreshKey }: { canEdit: boolean; refreshKey?: string | number }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [surveyId, setSurveyId] = useState('');

  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [draft, setDraft] = useState<Delegate[]>([]);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const [confirm, setConfirm] = useState<ClassRow[] | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);

  async function load(keepSurvey = true) {
    setLoading(true);
    try {
      const response = await fetch('/api/configuration/delegues', { cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || 'Chargement impossible.');
      setData(json);
      setError('');
      // Par défaut : le questionnaire le plus récent qui n'est pas un brouillon.
      if (!keepSurvey || !surveyId || !json.surveys.some((s: Survey) => s.id === surveyId)) {
        const best = json.surveys.find((s: Survey) => s.status !== 'draft') || json.surveys[0];
        setSurveyId(best?.id || '');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const survey = data?.surveys.find((s) => s.id === surveyId) || null;
  const ready = useMemo(() => (data?.classes || []).filter((c) => withEmail(c).length > 0), [data]);

  function openEdit(cls: ClassRow) {
    setEditError('');
    setEditing(cls);
    setDraft(
      [1, 2].map((position) => {
        const existing = cls.delegates.find((d) => d.position === position);
        return existing ? { ...existing } : { ...EMPTY, position };
      })
    );
  }

  function update(position: number, patch: Partial<Delegate>) {
    setDraft((current) => current.map((d) => (d.position === position ? { ...d, ...patch } : d)));
  }

  function pickVolunteer(position: number, adherentId: string) {
    const volunteer = editing?.volunteers.find((v) => v.adherentId === adherentId);
    if (!volunteer) return update(position, { adherentId: null });
    update(position, { adherentId, name: volunteer.name, email: volunteer.email, phone: volunteer.phone });
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setEditError('');
    try {
      const response = await fetch('/api/configuration/delegues', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: editing.id, delegates: draft }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || 'Enregistrement impossible.');
      setNotice(`Parents du conseil de ${editing.name} enregistrés.`);
      setEditing(null);
      await load();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function openConfirm(list: ClassRow[]) {
    setResult(null);
    setConfirm(list);
  }

  async function send() {
    if (!confirm) return;
    setSending(true);
    try {
      const response = await fetch('/api/configuration/delegues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', classIds: confirm.map((c) => c.id), surveyId: surveyId || null }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || 'Envoi impossible.');
      setResult(json);
      await load();
    } catch (e) {
      setResult({ sent: [], failed: [{ className: '', to: '', error: e instanceof Error ? e.message : 'Envoi impossible.' }], skipped: [] });
    } finally {
      setSending(false);
    }
  }

  const confirmEmails = (confirm || []).reduce((sum, c) => sum + withEmail(c).length, 0);

  return (
    <section className="card section-card cd">
      <div className="section-head">
        <div>
          <h2 className="section-title">
            <Users size={18} style={{ verticalAlign: '-3px', marginRight: 8 }} />
            Parents qui vont aux conseils de classe
          </h2>
          <p className="section-sub">
            1 ou 2 parents par classe. Le bouton « Envoyer remarques + code » leur écrit avec le code de la classe,
            le lien de l’application des conseils et les réponses des parents au questionnaire.
          </p>
        </div>

        {canEdit && (
          <div className="cd-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading || ready.length === 0 || !data?.emailReady}
              onClick={() => openConfirm(ready)}
            >
              <Send size={14} />
              Envoyer à toutes les classes ({ready.length})
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="notice notice-error" style={{ marginBottom: 14 }}>
          <AlertTriangle size={17} />
          <div>{error}</div>
        </div>
      )}
      {notice && !error && (
        <div className="notice" style={{ marginBottom: 14 }}>
          <Check size={17} />
          <div>{notice}</div>
        </div>
      )}
      {data && !data.emailReady && (
        <div className="notice notice-error" style={{ marginBottom: 14 }}>
          <AlertTriangle size={17} />
          <div>L’envoi d’e-mails n’est pas configuré (clé Resend dans Vercel) : tu peux noter les parents, mais pas encore leur écrire.</div>
        </div>
      )}

      {data && (
        <div className="cd-survey">
          <label htmlFor="cd-survey">Remarques à joindre :</label>
          <select id="cd-survey" className="input" value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
            <option value="">Aucune (seulement le code)</option>
            {data.surveys.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
                {
                  { open: ' (ouvert)', closed: ' (fermé)', ended: ' (terminé)', scheduled: ' (programmé)', draft: ' (brouillon)' }[
                    s.status
                  ]
                }
              </option>
            ))}
          </select>
          {data.surveys.length === 0 && (
            <span className="cd-muted">
              Pas encore de questionnaire : Scolarité → Questionnaire parents.
            </span>
          )}
        </div>
      )}

      {loading && !data && <p className="cd-muted">Chargement…</p>}

      {data && data.classes.length === 0 && <p className="cd-muted">Aucune classe pour l’année active.</p>}

      {data && data.classes.length > 0 && (
        <div className="cd-list">
          {data.classes.map((cls) => {
            const responses = survey ? survey.byClass[cls.id] || 0 : null;
            const emails = withEmail(cls);
            return (
              <article key={cls.id} className="cd-row">
                <div className="cd-class">
                  <strong>{cls.name}</strong>
                  {!cls.hasCode && (
                    <span className="cd-warn" title="Cette classe n’a pas encore de code : le parent recevra un message sans code.">
                      <AlertTriangle size={13} /> pas de code
                    </span>
                  )}
                  {responses !== null && (
                    <span className="cd-chip">
                      {responses} réponse{responses > 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                <div className="cd-people">
                  {cls.delegates.length === 0 ? (
                    <span className="cd-muted">Aucun parent noté</span>
                  ) : (
                    cls.delegates.map((d) => (
                      <div key={d.position} className="cd-person">
                        <span>{d.name}</span>
                        {d.email ? (
                          <span className="cd-muted cd-small">{d.email}</span>
                        ) : (
                          <span className="cd-warn" title="Pas d’e-mail : ce parent ne recevra rien.">
                            <AlertTriangle size={13} /> pas d’e-mail
                          </span>
                        )}
                      </div>
                    ))
                  )}
                  {cls.lastSend && (
                    <div className="cd-muted cd-small">
                      <Mail size={12} style={{ verticalAlign: '-2px' }} /> Envoyé le {dateTime(cls.lastSend.at)} ({cls.lastSend.responses} réponse
                      {cls.lastSend.responses > 1 ? 's' : ''})
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="cd-buttons">
                    <button type="button" className="btn" onClick={() => openEdit(cls)}>
                      <Pencil size={14} />
                      Parents
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={emails.length === 0 || !data.emailReady}
                      title={emails.length === 0 ? 'Ajoute d’abord un parent avec son e-mail.' : undefined}
                      onClick={() => openConfirm([cls])}
                    >
                      <Send size={14} />
                      Envoyer remarques + code
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Fenêtre : parents d'une classe */}
      {editing && (
        <div className="cd-overlay" role="dialog" aria-modal="true">
          <div className="cd-modal">
            <div className="cd-modal-head">
              <h2>Conseil de classe – {editing.name}</h2>
              <button type="button" className="cd-close" onClick={() => setEditing(null)} aria-label="Fermer">
                <X size={18} />
              </button>
            </div>

            {draft.map((d) => (
              <fieldset key={d.position} className="cd-fieldset">
                <legend>Parent {d.position}</legend>

                <label className="cd-label">Choisir parmi les volontaires</label>
                <select className="input" value={d.adherentId || ''} onChange={(e) => pickVolunteer(d.position, e.target.value)}>
                  <option value="">— Saisie libre —</option>
                  {editing.volunteers.map((v) => (
                    <option key={v.adherentId} value={v.adherentId}>
                      {v.name}
                      {v.allClasses ? ' (toutes classes)' : ''}
                    </option>
                  ))}
                </select>
                {editing.volunteers.length === 0 && (
                  <p className="cd-muted cd-small">Aucun adhérent volontaire pour cette classe : saisis le parent à la main.</p>
                )}

                <div className="cd-grid">
                  <div>
                    <label className="cd-label">Nom</label>
                    <input className="input" value={d.name} maxLength={120} onChange={(e) => update(d.position, { name: e.target.value })} />
                  </div>
                  <div>
                    <label className="cd-label">E-mail</label>
                    <input className="input" type="email" value={d.email} maxLength={200} onChange={(e) => update(d.position, { email: e.target.value })} />
                  </div>
                  <div>
                    <label className="cd-label">Téléphone</label>
                    <input className="input" type="tel" value={d.phone} maxLength={30} onChange={(e) => update(d.position, { phone: e.target.value })} />
                  </div>
                </div>

                {(d.name || d.email || d.phone) && (
                  <button type="button" className="cd-link" onClick={() => update(d.position, { name: '', email: '', phone: '', adherentId: null })}>
                    Retirer ce parent
                  </button>
                )}
              </fieldset>
            ))}

            {editError && <div className="cd-error">{editError}</div>}

            <div className="cd-modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)} disabled={saving}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fenêtre : confirmation d'envoi */}
      {confirm && data && (
        <div className="cd-overlay" role="dialog" aria-modal="true">
          <div className="cd-modal">
            <div className="cd-modal-head">
              <h2>{result ? 'Résultat de l’envoi' : 'Envoyer remarques et code ?'}</h2>
              <button type="button" className="cd-close" onClick={() => setConfirm(null)} aria-label="Fermer" disabled={sending}>
                <X size={18} />
              </button>
            </div>

            {!result && (
              <>
                <p>
                  {confirmEmails} e-mail{confirmEmails > 1 ? 's' : ''} vont partir (il en reste {data.quota.remaining} aujourd’hui sur{' '}
                  {data.quota.limit}).
                </p>
                <ul className="cd-recap">
                  {confirm.map((c) => (
                    <li key={c.id}>
                      <strong>{c.name}</strong> → {withEmail(c).map((d) => d.name).join(' et ')}
                      {!c.hasCode && <span className="cd-warn"> (pas de code)</span>}
                      {survey && (
                        <span className="cd-muted">
                          {' '}
                          · {survey.byClass[c.id] || 0} réponse{(survey.byClass[c.id] || 0) > 1 ? 's' : ''}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="cd-muted cd-small">
                  {survey
                    ? `Remarques jointes : « ${survey.title} », avec le nom des élèves.`
                    : 'Aucun questionnaire choisi : seulement le code et le lien de l’application.'}
                </p>
                <div className="cd-modal-actions">
                  <button type="button" className="btn" onClick={() => setConfirm(null)} disabled={sending}>
                    Annuler
                  </button>
                  <button type="button" className="btn btn-primary" onClick={send} disabled={sending || confirmEmails === 0}>
                    <Send size={14} />
                    {sending ? 'Envoi…' : 'Envoyer'}
                  </button>
                </div>
              </>
            )}

            {result && (
              <>
                {result.sent.length > 0 && (
                  <div className="notice" style={{ marginBottom: 10 }}>
                    <Check size={17} />
                    <div>
                      Envoyé pour {result.sent.map((s) => s.className).join(', ')}.
                    </div>
                  </div>
                )}
                {result.failed.map((f, i) => (
                  <div key={i} className="cd-error">
                    {f.className ? `${f.className} (${f.to}) : ` : ''}
                    {f.error}
                  </div>
                ))}
                {result.skipped.map((s, i) => (
                  <div key={i} className="cd-muted cd-small">
                    {s.className} : {s.reason}
                  </div>
                ))}
                <div className="cd-modal-actions">
                  <button type="button" className="btn btn-primary" onClick={() => setConfirm(null)}>
                    Fermer
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <style jsx global>{`
        .cd {
          margin-top: 18px;
        }
        .cd-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .cd-survey {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 14px;
        }
        .cd-survey label {
          font-weight: 700;
          font-size: 14px;
        }
        .cd-survey select {
          max-width: 420px;
        }
        .cd-muted {
          color: var(--gipe-muted);
        }
        .cd-small {
          font-size: 12px;
        }
        .cd-list {
          display: grid;
          gap: 8px;
        }
        .cd-row {
          display: grid;
          grid-template-columns: 170px 1fr auto;
          gap: 12px;
          align-items: center;
          padding: 12px 14px;
          border: 1px solid var(--gipe-line);
          border-radius: 12px;
          background: var(--gipe-surface, #fff);
        }
        .cd-class {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .cd-class strong {
          font-size: 16px;
          margin-right: 4px;
        }
        .cd-chip {
          font-size: 12px;
          padding: 2px 8px;
          border-radius: 999px;
          background: #f3ede6;
        }
        .cd-warn {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          font-size: 12px;
          color: #c2410c !important;
          font-weight: 700;
        }
        .cd-people {
          display: grid;
          gap: 4px;
          font-size: 14px;
        }
        .cd-person {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: baseline;
        }
        .cd-buttons {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }
        .cd-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(36, 28, 27, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .cd-modal {
          width: min(620px, 100%);
          max-height: calc(100vh - 32px);
          overflow: auto;
          background: #fff;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
        }
        .cd-modal-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          margin-bottom: 12px;
        }
        .cd-modal-head h2 {
          margin: 0;
          font-size: 19px;
        }
        .cd-close {
          border: 0;
          background: transparent;
          cursor: pointer;
          padding: 4px;
        }
        .cd-fieldset {
          border: 1px solid var(--gipe-line);
          border-radius: 12px;
          padding: 12px 14px;
          margin: 0 0 12px;
        }
        .cd-fieldset legend {
          font-weight: 700;
          padding: 0 6px;
        }
        .cd-label {
          display: block;
          font-size: 12px;
          font-weight: 700;
          margin: 8px 0 4px;
          color: var(--gipe-muted);
        }
        .cd-grid {
          display: grid;
          grid-template-columns: 1fr 1fr 150px;
          gap: 8px;
        }
        .cd-link {
          margin-top: 8px;
          border: 0;
          background: transparent;
          color: #b91c1c;
          cursor: pointer;
          padding: 0;
          font-size: 13px;
          text-decoration: underline;
        }
        .cd-error {
          margin: 8px 0;
          padding: 10px 12px;
          border-radius: 10px;
          background: #fdecec;
          color: #b91c1c;
          font-size: 14px;
        }
        .cd-recap {
          margin: 8px 0 10px;
          padding-left: 18px;
          line-height: 1.6;
        }
        .cd-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 14px;
        }
        @media (max-width: 820px) {
          .cd .section-head {
            flex-direction: column;
            align-items: stretch;
          }
          .cd-row {
            grid-template-columns: 1fr;
          }
          .cd-buttons {
            justify-content: flex-start;
          }
          .cd-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
