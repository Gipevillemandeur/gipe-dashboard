'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, Mail, Pencil, School, Send, Users, X } from 'lucide-react';
import { councilLabel } from '@/lib/survey';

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
  council: { date: string | null; time: string | null };
  delegates: Delegate[];
  volunteers: Volunteer[];
  lastSend: { at: string; to: string; responses: number; by: string | null } | null;
};
type Survey = { id: string; title: string; status: 'draft' | 'scheduled' | 'open' | 'ended' | 'closed'; byClass: Record<string, number> };
type Data = {
  schoolYear: string | null;
  appUrl: string;
  emailReady: boolean;
  councilsReady: boolean;
  quota: { limit: number; remaining: number };
  college: { to: string[]; lastSentAt: string | null; includeContacts: boolean; ready: boolean; defaultMessage: string };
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
  const [councilDate, setCouncilDate] = useState('');
  const [councilTime, setCouncilTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const [confirm, setConfirm] = useState<ClassRow[] | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);

  // Envoi de la liste au collège
  const [collegeOpen, setCollegeOpen] = useState(false);
  const [collegeTo, setCollegeTo] = useState('');
  const [collegeSubject, setCollegeSubject] = useState('');
  const [collegeMessage, setCollegeMessage] = useState('');
  const [collegeContacts, setCollegeContacts] = useState(false);
  const [collegeCopy, setCollegeCopy] = useState(true);
  const [collegeSending, setCollegeSending] = useState(false);
  const [collegeError, setCollegeError] = useState('');
  const [collegeDone, setCollegeDone] = useState('');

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
    setCouncilDate(cls.council?.date || '');
    setCouncilTime(cls.council?.time || '');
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
        body: JSON.stringify({ classId: editing.id, delegates: draft, councilDate, councilTime }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || 'Enregistrement impossible.');
      setNotice(`Conseil de ${editing.name} enregistré.`);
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

  function openCollege() {
    if (!data) return;
    setCollegeTo(data.college.to.join(', '));
    setCollegeSubject(`Parents d’élèves aux conseils de classe – ${data.schoolYear || ''}`.trim());
    setCollegeMessage(data.college.defaultMessage);
    setCollegeContacts(data.college.includeContacts);
    setCollegeCopy(true);
    setCollegeError('');
    setCollegeDone('');
    setCollegeOpen(true);
  }

  async function sendCollege() {
    setCollegeSending(true);
    setCollegeError('');
    try {
      const response = await fetch('/api/configuration/delegues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'college',
          to: collegeTo.split(/[\s,;]+/).filter(Boolean),
          subject: collegeSubject,
          message: collegeMessage,
          includeContacts: collegeContacts,
          copy: collegeCopy,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || 'Envoi impossible.');
      if (json.failed?.length) {
        setCollegeError(json.failed.map((f: { to: string; error: string }) => `${f.to} : ${f.error}`).join(' — '));
      }
      if (json.sent?.length) setCollegeDone(`Liste envoyée à ${json.sent.join(', ')}.`);
      await load();
    } catch (e) {
      setCollegeError(e instanceof Error ? e.message : 'Envoi impossible.');
    } finally {
      setCollegeSending(false);
    }
  }

  const withoutParent = (data?.classes || []).filter((c) => c.delegates.length === 0);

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
              className="btn"
              disabled={loading || !data?.emailReady || !(data?.classes || []).some((c) => c.delegates.length)}
              onClick={openCollege}
              title="Envoyer au collège la liste des parents qui vont à chaque conseil"
            >
              <School size={14} />
              Envoyer la liste au collège
            </button>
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

      {data?.college.lastSentAt && (
        <p className="cd-muted cd-small" style={{ margin: '0 0 12px' }}>
          <School size={12} style={{ verticalAlign: '-2px' }} /> Liste envoyée au collège le {dateTime(data.college.lastSentAt)} (
          {data.college.to.join(', ')}).
        </p>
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
                  {councilLabel(cls.council?.date, cls.council?.time) ? (
                    <div className="cd-date">
                      <CalendarDays size={13} /> {councilLabel(cls.council.date, cls.council.time)}
                    </div>
                  ) : (
                    <div className="cd-muted cd-small">Date du conseil non notée</div>
                  )}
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
                      Date et parents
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

            <fieldset className="cd-fieldset">
              <legend>Date du conseil</legend>
              {!data?.councilsReady && (
                <p className="cd-error" style={{ margin: '0 0 8px' }}>Lance d’abord migration_questionnaire_v3.sql dans Supabase.</p>
              )}
              <div className="cd-grid cd-grid-2">
                <div>
                  <label className="cd-label">Date</label>
                  <input className="input" type="date" value={councilDate} onChange={(e) => setCouncilDate(e.target.value)} />
                </div>
                <div>
                  <label className="cd-label">Heure</label>
                  <input className="input" type="time" value={councilTime} onChange={(e) => setCouncilTime(e.target.value)} />
                </div>
              </div>
              <p className="cd-muted cd-small" style={{ margin: '6px 0 0' }}>
                {councilLabel(councilDate, councilTime)
                  ? `Les parents liront : « Le conseil de classe aura lieu le ${councilLabel(councilDate, councilTime)}. »`
                  : 'Facultatif. Elle apparaîtra dans l’e-mail aux parents et dans la liste envoyée au collège.'}
              </p>
            </fieldset>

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

      {/* Fenêtre : liste au collège */}
      {collegeOpen && data && (
        <div className="cd-overlay" role="dialog" aria-modal="true">
          <div className="cd-modal cd-modal-wide">
            <div className="cd-modal-head">
              <h2>Envoyer la liste au collège</h2>
              <button type="button" className="cd-close" onClick={() => setCollegeOpen(false)} aria-label="Fermer" disabled={collegeSending}>
                <X size={18} />
              </button>
            </div>

            {!data.college.ready && (
              <div className="cd-error">Lance d’abord migration_questionnaire_v3.sql dans Supabase pour que les adresses du collège soient mémorisées.</div>
            )}

            <label className="cd-label">Adresse(s) e-mail du collège (séparées par une virgule)</label>
            <input
              className="input"
              value={collegeTo}
              placeholder="Ex. : secretariat@college… , direction@college…"
              onChange={(e) => setCollegeTo(e.target.value)}
            />
            <p className="cd-muted cd-small" style={{ margin: '4px 0 0' }}>Mémorisées pour la prochaine fois.</p>

            <label className="cd-label">Objet</label>
            <input className="input" value={collegeSubject} maxLength={200} onChange={(e) => setCollegeSubject(e.target.value)} />

            <label className="cd-label">Message</label>
            <textarea className="input cd-textarea" rows={7} value={collegeMessage} onChange={(e) => setCollegeMessage(e.target.value)} />

            <div className="cd-checks">
              <label>
                <input type="checkbox" checked={collegeContacts} onChange={(e) => setCollegeContacts(e.target.checked)} />
                Ajouter l’e-mail et le téléphone des parents
              </label>
              <label>
                <input type="checkbox" checked={collegeCopy} onChange={(e) => setCollegeCopy(e.target.checked)} />
                Copie au GIPE (contact@gipevillemandeur.com)
              </label>
            </div>

            <label className="cd-label">Aperçu du tableau envoyé</label>
            <div className="cd-preview">
              <table>
                <thead>
                  <tr>
                    <th>Classe</th>
                    {data.classes.some((c) => c.council?.date) && <th>Date du conseil</th>}
                    <th>Parent(s) au conseil</th>
                    {collegeContacts && <th>Contact</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.classes.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      {data.classes.some((x) => x.council?.date) && (
                        <td className="cd-small">{councilLabel(c.council?.date, c.council?.time) || '—'}</td>
                      )}
                      <td>
                        {c.delegates.length ? (
                          c.delegates.map((d) => <div key={d.position}>{d.name}</div>)
                        ) : (
                          <span className="cd-muted">Aucun parent du GIPE</span>
                        )}
                      </td>
                      {collegeContacts && (
                        <td className="cd-small">
                          {c.delegates.map((d) => (
                            <div key={d.position}>{[d.email, d.phone].filter(Boolean).join(' · ') || '—'}</div>
                          ))}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {withoutParent.length > 0 && (
              <p className="cd-warn" style={{ marginTop: 8 }}>
                <AlertTriangle size={13} /> {withoutParent.length} classe{withoutParent.length > 1 ? 's' : ''} sans parent :{' '}
                {withoutParent.map((c) => c.name).join(', ')}
              </p>
            )}

            {collegeError && <div className="cd-error">{collegeError}</div>}
            {collegeDone && (
              <div className="notice" style={{ marginTop: 10 }}>
                <Check size={17} />
                <div>{collegeDone}</div>
              </div>
            )}

            <div className="cd-modal-actions">
              <button type="button" className="btn" onClick={() => setCollegeOpen(false)} disabled={collegeSending}>
                {collegeDone ? 'Fermer' : 'Annuler'}
              </button>
              {!collegeDone && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={sendCollege}
                  disabled={collegeSending || !collegeTo.trim() || !collegeSubject.trim()}
                >
                  <Send size={14} />
                  {collegeSending ? 'Envoi…' : 'Envoyer au collège'}
                </button>
              )}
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
          margin-top: 0;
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
        .cd-date {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 13px;
          font-weight: 700;
          color: #1e4fa3;
        }
        .cd-grid-2 {
          grid-template-columns: 1fr 1fr !important;
        }
        .cd-modal-wide {
          width: min(760px, 100%);
        }
        .cd-textarea {
          width: 100%;
          box-sizing: border-box;
          resize: vertical;
          font-family: inherit;
          line-height: 1.45;
        }
        .cd-checks {
          display: grid;
          gap: 6px;
          margin-top: 12px;
          font-size: 14px;
        }
        .cd-checks label {
          display: flex;
          gap: 8px;
          align-items: center;
          cursor: pointer;
        }
        .cd-preview {
          max-height: 280px;
          overflow: auto;
          border: 1px solid var(--gipe-line);
          border-radius: 10px;
        }
        .cd-preview table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        .cd-preview th,
        .cd-preview td {
          text-align: left;
          padding: 6px 9px;
          border-bottom: 1px solid #f1e8e0;
          vertical-align: top;
        }
        .cd-preview th {
          background: #faf5f0;
          position: sticky;
          top: 0;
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
