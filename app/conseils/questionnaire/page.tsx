'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  CopyPlus,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { useCanEdit } from '@/lib/use-access';
import ReadOnlyBadge from '@/components/ReadOnlyBadge';
import { QUESTION_TYPES, frenchDate, parisToday, type Question, type QuestionType, type SurveyState, type Synthesis } from '@/lib/survey';

/*
 * Scolarité → Questionnaire parents
 * Créer / modifier le questionnaire, l'ouvrir aux parents, voir les réponses.
 * L'envoi aux parents qui vont au conseil se fait dans Configuration → Préparation conseil de classe → Parents délégués.
 */

type Survey = {
  id: string;
  title: string;
  intro: string;
  questions: Question[];
  status: 'draft' | 'open' | 'closed';
  state: SurveyState;
  startsOn: string | null;
  endsOn: string | null;
  sentClasses: string[];
  token: string;
  createdAt: string;
  total: number;
  byClass: Record<string, number>;
};
type ClassItem = { id: string; name: string };
type Choice = Synthesis['choices'][number];
type Bilan = { count: number; overall: Choice[]; classes: { id: string; name: string; count: number; choices: Choice[] }[] };
type ResponseItem = { id: string; className?: string; studentName: string | null; answers: Record<string, string>; createdAt: string };

function stateBadge(survey: Survey) {
  switch (survey.state) {
    case 'scheduled':
      return { label: `Programmé : ouvre le ${frenchDate(survey.startsOn)}`, className: 'badge badge-info' };
    case 'open':
      return { label: survey.endsOn ? `Ouvert jusqu’au ${frenchDate(survey.endsOn)}` : 'Ouvert aux parents', className: 'badge badge-ok' };
    case 'ended':
      return { label: `Terminé le ${frenchDate(survey.endsOn)}`, className: 'badge badge-warn' };
    case 'closed':
      return { label: 'Fermé', className: 'badge badge-warn' };
    default:
      return { label: 'Brouillon', className: 'badge' };
  }
}

// Classes qui ont des réponses mais n'ont pas encore reçu l'e-mail « remarques + code ».
function notSent(survey: Survey, classes: ClassItem[]) {
  return classes.filter((c) => survey.byClass[c.id] && !survey.sentClasses.includes(c.id));
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

function csvCell(value: unknown) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function QuestionnairePage() {
  const { canEdit, readOnly } = useCanEdit('schooling');

  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [schoolYear, setSchoolYear] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newStart, setNewStart] = useState(() => parisToday());
  const [newEnd, setNewEnd] = useState('');
  const [newFrom, setNewFrom] = useState('template');
  const [editing, setEditing] = useState<Survey | null>(null);
  const [editError, setEditError] = useState('');

  const [viewing, setViewing] = useState<Survey | null>(null);
  const [viewClass, setViewClass] = useState('');
  const [responses, setResponses] = useState<ResponseItem[]>([]);
  const [synthesis, setSynthesis] = useState<Synthesis | null>(null);
  const [responsesLoading, setResponsesLoading] = useState(false);
  const [openResponse, setOpenResponse] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<Survey | null>(null);

  const [bilanOf, setBilanOf] = useState<Survey | null>(null);
  const [bilan, setBilan] = useState<Bilan | null>(null);

  async function load() {
    setLoading(true);
    try {
      const response = await fetch('/api/questionnaire', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Chargement impossible.');
      setSurveys(data.surveys || []);
      setClasses(data.classes || []);
      setSchoolYear(data.schoolYear || null);
      setError('');
      return data.surveys as Survey[];
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.');
      return [];
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function call(method: string, body?: unknown, query = '') {
    const response = await fetch(`/api/questionnaire${query}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || 'Opération impossible.');
    return data;
  }

  async function create() {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const data = await call('POST', { action: 'create', title: newTitle, startsOn: newStart, endsOn: newEnd, from: newFrom });
      setNewTitle('');
      setNewEnd('');
      setNewFrom('template');
      const list = await load();
      const created = list.find((s) => s.id === data.id);
      setMessage('Questionnaire créé (en brouillon, sans aucune réponse). Vérifie les questions et les dates, puis ouvre-le aux parents.');
      if (created) openEditor(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(survey: Survey, status: Survey['status']) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await call('PUT', { id: survey.id, status });
      await load();
      setMessage(
        status === 'open' && survey.startsOn && survey.startsOn > parisToday()
          ? `Questionnaire programmé : les parents pourront répondre à partir du ${frenchDate(survey.startsOn)}. Tu peux déjà copier le lien.`
          : status === 'open'
          ? 'Questionnaire ouvert : copie le lien et envoie-le aux parents.'
          : status === 'closed'
            ? 'Questionnaire fermé : les parents ne peuvent plus répondre.'
            : 'Questionnaire remis en brouillon.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  }

  // « Dupliquer » : prépare le formulaire de création avec ce questionnaire comme point de départ.
  function duplicate(survey: Survey) {
    setNewFrom(survey.id);
    setNewTitle(`${survey.title} (copie)`);
    setNewStart(parisToday());
    setNewEnd('');
    setMessage('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      const input = document.getElementById('qm-new-title') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    }, 350);
  }

  function publicLink(survey: Survey) {
    return `${window.location.origin}/questionnaire/${survey.token}`;
  }

  async function copyLink(survey: Survey) {
    try {
      await navigator.clipboard.writeText(publicLink(survey));
      setMessage('Lien copié ! Colle-le dans un e-mail, Pronote, WhatsApp…');
    } catch {
      window.prompt('Copie ce lien :', publicLink(survey));
    }
  }

  async function remove(survey: Survey) {
    setBusy(true);
    try {
      await call('DELETE', undefined, `?id=${encodeURIComponent(survey.id)}`);
      setConfirmDelete(null);
      if (viewing?.id === survey.id) setViewing(null);
      await load();
      setMessage('Questionnaire supprimé.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- Éditeur ----------------------------- */

  function openEditor(survey: Survey) {
    setEditError('');
    setEditing(JSON.parse(JSON.stringify(survey)));
  }

  function updateQuestion(index: number, patch: Partial<Question>) {
    setEditing((current) => {
      if (!current) return current;
      const questions = current.questions.map((q, i) => (i === index ? { ...q, ...patch } : q));
      return { ...current, questions };
    });
  }

  function moveQuestion(index: number, delta: number) {
    setEditing((current) => {
      if (!current) return current;
      const target = index + delta;
      if (target < 0 || target >= current.questions.length) return current;
      const questions = [...current.questions];
      [questions[index], questions[target]] = [questions[target], questions[index]];
      return { ...current, questions };
    });
  }

  function removeQuestion(index: number) {
    setEditing((current) => {
      if (!current) return current;
      const removed = current.questions[index];
      const questions = current.questions
        .filter((_, i) => i !== index)
        .map((q) => (q.showIf?.question === removed.id ? { ...q, showIf: null } : q));
      return { ...current, questions };
    });
  }

  function addQuestion() {
    setEditing((current) => {
      if (!current) return current;
      const last = current.questions[current.questions.length - 1];
      return {
        ...current,
        questions: [
          ...current.questions,
          {
            id: `q_${Date.now().toString(36)}`,
            section: last?.section || '',
            label: '',
            type: 'long',
            required: false,
            summary: true,
          },
        ],
      };
    });
  }

  async function saveEditor() {
    if (!editing) return;
    setBusy(true);
    setEditError('');
    try {
      await call('PUT', {
        id: editing.id,
        title: editing.title,
        intro: editing.intro,
        questions: editing.questions,
        startsOn: editing.startsOn || '',
        endsOn: editing.endsOn || '',
      });
      setEditing(null);
      await load();
      setMessage('Questionnaire enregistré.');
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- Réponses ----------------------------- */

  async function loadResponses(survey: Survey, classId: string) {
    setViewClass(classId);
    setResponses([]);
    setSynthesis(null);
    setOpenResponse(null);
    if (!classId) return;
    setResponsesLoading(true);
    try {
      const data = await call('GET', undefined, `?id=${encodeURIComponent(survey.id)}&classId=${encodeURIComponent(classId)}`);
      setResponses(data.responses || []);
      setSynthesis(data.synthesis || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.');
    } finally {
      setResponsesLoading(false);
    }
  }

  async function openBilan(survey: Survey) {
    setViewing(null);
    setBilanOf(survey);
    setBilan(null);
    try {
      setBilan(await call('GET', undefined, `?id=${encodeURIComponent(survey.id)}&bilan=1`));
      setTimeout(() => document.getElementById('qm-bilan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bilan impossible.');
      setBilanOf(null);
    }
  }

  function exportBilan() {
    if (!bilan || !bilanOf) return;
    const lines: string[] = [];
    for (const question of bilan.overall) {
      lines.push(csvCell(question.label));
      lines.push(['Classe', 'Réponses', ...question.options.map((o) => o.label)].map(csvCell).join(';'));
      lines.push(['Tout le collège', question.total, ...question.options.map((o) => `${o.percent} %`)].map(csvCell).join(';'));
      for (const cls of bilan.classes) {
        const mine = cls.choices.find((c) => c.label === question.label);
        if (!mine) continue;
        lines.push([cls.name, mine.total, ...mine.options.map((o) => `${o.percent} %`)].map(csvCell).join(';'));
      }
      lines.push('');
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bilan - ${bilanOf.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'questionnaire'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function openResponses(survey: Survey) {
    setBilanOf(null);
    setViewing(survey);
    const first = classes.find((c) => (survey.byClass[c.id] || 0) > 0);
    // Sans question « Classe » (ex. sondage cantine) : toutes les réponses d'un coup.
    loadResponses(survey, survey.questions.some((q) => q.type === 'class') && first ? first.id : 'all');
  }

  async function deleteResponse(item: ResponseItem) {
    if (!viewing) return;
    if (!window.confirm(`Supprimer la réponse pour ${item.studentName || 'cet élève'} ?`)) return;
    try {
      await call('DELETE', undefined, `?responseId=${encodeURIComponent(item.id)}`);
      const list = await load();
      const fresh = list.find((s) => s.id === viewing.id);
      if (fresh) setViewing(fresh);
      await loadResponses(viewing, viewClass);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Suppression impossible.');
    }
  }

  async function exportCsv(survey: Survey) {
    try {
      const data = await call('GET', undefined, `?id=${encodeURIComponent(survey.id)}&classId=all`);
      const questions = survey.questions.filter((q) => q.type !== 'info' && q.type !== 'class' && q.type !== 'student');
      const header = ['Date', 'Classe', 'Élève', ...questions.map((q) => q.label)];
      const lines = (data.responses as ResponseItem[])
        .sort((a, b) => String(a.className).localeCompare(String(b.className), 'fr', { numeric: true }))
        .map((r) => [dateTime(r.createdAt), r.className, r.studentName, ...questions.map((q) => r.answers[q.id] || '')].map(csvCell).join(';'));
      const blob = new Blob(['﻿' + [header.map(csvCell).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${survey.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'questionnaire'}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export impossible.');
    }
  }

  const singleQuestions = useMemo(
    () => (editing ? editing.questions.filter((q) => q.type === 'single') : []),
    [editing]
  );

  /* ----------------------------- Affichage ----------------------------- */

  return (
    <main className="page qm">
      <div className="topbar">
        <div>
          <div className="eyebrow">Scolarité · Questionnaire parents</div>
          <h1>
            Questionnaire parents {readOnly && <ReadOnlyBadge />}
          </h1>
          <div className="kicker">
            Année active : {schoolYear || 'aucune'}. Les parents répondent sans compte, avec un lien. Pour envoyer les
            remarques aux parents qui vont au conseil : Configuration → Préparation conseil de classe → Parents délégués.
          </div>
        </div>
        <div className="topbar-right">
          <Link className="btn" href="/conseils">
            <ArrowLeft size={14} />
            Scolarité
          </Link>
        </div>
      </div>

      {(message || error) && (
        <div className={`notice ${error ? 'notice-error' : ''}`} style={{ marginBottom: 18 }}>
          {error ? <AlertTriangle size={17} /> : <Check size={17} />}
          <div>{error || message}</div>
        </div>
      )}

      {canEdit && (
        <section className="card section-card">
          <h2 className="section-title">
            <Plus size={18} style={{ verticalAlign: '-3px', marginRight: 8 }} />
            Nouveau questionnaire
          </h2>
          <p className="section-sub">
            Choisis le point de départ : le modèle « conseil de classe », un questionnaire vierge, ou la copie d’un questionnaire
            existant (seulement les questions : les réponses ne sont jamais copiées). Il est créé en brouillon : vérifie les
            questions, puis clique sur « Ouvrir ». Les parents répondent du jour de début au jour de fin inclus.
          </p>
          <div className="qm-create">
            <div className="qm-field qm-from">
              <label className="qm-label">Partir de</label>
              <select className="input" value={newFrom} onChange={(e) => setNewFrom(e.target.value)}>
                <option value="template">Modèle « conseil de classe »</option>
                <option value="blank">Questionnaire vierge</option>
                {surveys.map((s) => (
                  <option key={s.id} value={s.id}>
                    Copie de : {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="qm-field qm-grow">
              <label className="qm-label">Titre</label>
              <input
                id="qm-new-title"
                className="input"
                placeholder="Ex. : Préparation conseil de classe 2e trimestre"
                value={newTitle}
                maxLength={160}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newTitle.trim()) create();
                }}
              />
            </div>
            <div className="qm-field">
              <label className="qm-label">Début</label>
              <input className="input" type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
            </div>
            <div className="qm-field">
              <label className="qm-label">Fin (facultatif)</label>
              <input className="input" type="date" value={newEnd} min={newStart || undefined} onChange={(e) => setNewEnd(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary qm-create-btn" onClick={create} disabled={busy || !newTitle.trim()}>
              <Plus size={14} />
              Créer
            </button>
          </div>
        </section>
      )}

      <section className="card section-card" style={{ marginTop: 18 }}>
        <h2 className="section-title">
          <ClipboardList size={18} style={{ verticalAlign: '-3px', marginRight: 8 }} />
          Questionnaires de l’année
        </h2>

        {loading && surveys.length === 0 && <p className="qm-muted">Chargement…</p>}
        {!loading && surveys.length === 0 && <p className="qm-muted">Aucun questionnaire pour le moment.</p>}

        <div className="qm-list">
          {surveys.map((survey) => (
            <article key={survey.id} className="qm-item">
              <div className="qm-item-main">
                <div className="qm-item-title">
                  <strong>{survey.title}</strong>
                  <span className={stateBadge(survey).className}>{stateBadge(survey).label}</span>
                </div>
                <div className="qm-muted qm-small">
                  {survey.total} réponse{survey.total > 1 ? 's' : ''} · {survey.questions.filter((q) => q.type !== 'info').length} questions · créé le{' '}
                  {dateTime(survey.createdAt)}
                  {survey.state === 'scheduled' && survey.endsOn ? ` · jusqu’au ${frenchDate(survey.endsOn)}` : ''}
                  {survey.state === 'draft' && (survey.startsOn || survey.endsOn)
                    ? ` · prévu ${survey.startsOn ? `du ${frenchDate(survey.startsOn)}` : ''}${survey.endsOn ? ` au ${frenchDate(survey.endsOn)}` : ''}`
                    : ''}
                </div>
                {survey.total > 0 && (
                  <div className="qm-chips">
                    {classes
                      .filter((c) => survey.byClass[c.id])
                      .map((c) => (
                        <span key={c.id} className="qm-chip">
                          {c.name} : {survey.byClass[c.id]}
                        </span>
                      ))}
                  </div>
                )}
                {(survey.state === 'ended' || survey.state === 'closed') && canEdit && (
                  <div className="qm-done">
                    {notSent(survey, classes).length === 0 ? (
                      <>
                        <Check size={14} />
                        <span>
                          {survey.total > 0 ? 'Remarques envoyées à toutes les classes qui ont répondu : ' : ''}
                          tu peux supprimer ce questionnaire (rien n’est gardé).
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle size={14} />
                        <span>
                          Pas encore envoyé aux parents du conseil : {notSent(survey, classes).map((c) => c.name).join(', ')}{' '}
                          (Configuration → Préparation conseil de classe → Parents délégués).
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="qm-item-actions">
                {(survey.state === 'open' || survey.state === 'scheduled') && (
                  <button type="button" className="btn btn-primary" onClick={() => copyLink(survey)}>
                    <Copy size={14} />
                    Copier le lien
                  </button>
                )}
                <a className="btn" href={`/questionnaire/${survey.token}`} target="_blank" rel="noopener noreferrer">
                  <Eye size={14} />
                  Voir
                </a>
                {survey.total > 0 && (
                  <>
                    <button type="button" className="btn" onClick={() => openBilan(survey)}>
                      <BarChart3 size={14} />
                      Bilan
                    </button>
                    <button type="button" className="btn" onClick={() => openResponses(survey)}>
                      <ClipboardList size={14} />
                      Réponses
                    </button>
                    <button type="button" className="btn" onClick={() => exportCsv(survey)}>
                      <Download size={14} />
                      Tableur
                    </button>
                  </>
                )}
                {canEdit && (
                  <>
                    <button type="button" className="btn" onClick={() => openEditor(survey)}>
                      <Pencil size={14} />
                      Questions
                    </button>
                    <button type="button" className="btn" onClick={() => duplicate(survey)} title="Nouveau questionnaire avec les mêmes questions, sans les réponses">
                      <CopyPlus size={14} />
                      Dupliquer
                    </button>
                    {survey.state === 'ended' ? null : survey.status !== 'open' ? (
                      <button type="button" className="btn" onClick={() => setStatus(survey, 'open')} disabled={busy}>
                        <Play size={14} />
                        {survey.startsOn && survey.startsOn > parisToday() ? 'Programmer' : 'Ouvrir'}
                      </button>
                    ) : (
                      <button type="button" className="btn" onClick={() => setStatus(survey, 'closed')} disabled={busy}>
                        <Lock size={14} />
                        Fermer
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn qm-danger ${survey.state === 'ended' || survey.state === 'closed' ? 'qm-danger-strong' : ''}`}
                      onClick={() => setConfirmDelete(survey)}
                      title="Supprimer définitivement"
                    >
                      <Trash2 size={14} />
                      {survey.state === 'ended' || survey.state === 'closed' ? 'Supprimer' : ''}
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------------- Bilan général ---------------------- */}
      {bilanOf && (
        <section id="qm-bilan" className="card section-card" style={{ marginTop: 18 }}>
          <div className="section-head">
            <div>
              <h2 className="section-title">Bilan général – {bilanOf.title}</h2>
              <p className="section-sub">
                Pourcentages de tout le collège, puis classe par classe (sans nom d’élève).
                {bilan ? ` ${bilan.count} réponse${bilan.count > 1 ? 's' : ''} en tout.` : ''}
              </p>
            </div>
            <div className="qm-item-actions">
              {bilan && bilan.overall.length > 0 && (
                <button type="button" className="btn" onClick={exportBilan}>
                  <Download size={14} />
                  Tableur du bilan
                </button>
              )}
              <button type="button" className="btn" onClick={() => setBilanOf(null)}>
                <X size={14} />
                Fermer
              </button>
            </div>
          </div>

          {!bilan && <p className="qm-muted">Chargement…</p>}
          {bilan && bilan.overall.length === 0 && <p className="qm-muted">Aucune question à choix n’a encore de réponse.</p>}

          {bilan?.overall.map((question) => (
            <div key={question.label} className="qm-bilan-block">
              <p className="qm-synth-q">{question.label}</p>
              <div className="qm-table-wrap">
                <table className="qm-bilan">
                  <thead>
                    <tr>
                      <th>Classe</th>
                      {question.options.map((o) => (
                        <th key={o.label}>{o.label}</th>
                      ))}
                      <th>Réponses</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="qm-bilan-total">
                      <td>Tout le collège</td>
                      {question.options.map((o) => (
                        <td key={o.label} style={{ background: `rgba(143, 33, 28, ${(o.percent / 100) * 0.35})` }}>
                          {o.percent} %
                        </td>
                      ))}
                      <td>{question.total}</td>
                    </tr>
                    {bilan.classes.map((cls) => {
                      const mine = cls.choices.find((c) => c.label === question.label);
                      if (!mine) return null;
                      return (
                        <tr key={cls.id}>
                          <td>{cls.name}</td>
                          {mine.options.map((o) => (
                            <td key={o.label} style={{ background: `rgba(143, 33, 28, ${(o.percent / 100) * 0.35})` }}>
                              {o.percent} %
                            </td>
                          ))}
                          <td>{mine.total}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* ---------------------- Réponses d'une classe ---------------------- */}
      {viewing && (
        <section className="card section-card" style={{ marginTop: 18 }}>
          <div className="section-head">
            <div>
              <h2 className="section-title">Réponses – {viewing.title}</h2>
              <p className="section-sub">Les noms des élèves sont réservés aux parents délégués.</p>
            </div>
            <button type="button" className="btn" onClick={() => setViewing(null)}>
              <X size={14} />
              Fermer
            </button>
          </div>

          <div className="qm-create" style={{ marginBottom: 14 }}>
            <select className="input" value={viewClass} onChange={(e) => loadResponses(viewing, e.target.value)}>
              <option value="">Choisir la classe…</option>
              <option value="all">Toutes les classes ({viewing.total})</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({viewing.byClass[c.id] || 0})
                </option>
              ))}
            </select>
          </div>

          {responsesLoading && <p className="qm-muted">Chargement…</p>}

          {!responsesLoading && viewClass && responses.length === 0 && <p className="qm-muted">Aucune réponse pour cette classe.</p>}

          {synthesis && synthesis.count > 0 && (
            <div className="qm-synth">
              <h3>Synthèse ({synthesis.count} réponse{synthesis.count > 1 ? 's' : ''})</h3>
              {synthesis.choices.map((choice) => (
                <div key={choice.label} className="qm-synth-block">
                  <p className="qm-synth-q">{choice.label}</p>
                  {choice.options.map((o) => (
                    <div key={o.label} className="qm-bar-row">
                      <span className="qm-bar-label">{o.label}</span>
                      <span className="qm-bar">
                        <span style={{ width: `${o.percent}%` }} />
                      </span>
                      <span className="qm-bar-value">
                        <strong>{o.percent} %</strong> ({o.count})
                      </span>
                    </div>
                  ))}
                </div>
              ))}
              {synthesis.texts.map((block) => (
                <div key={block.label} className="qm-synth-block">
                  <p className="qm-synth-q">{block.label}</p>
                  <ul>
                    {block.items.map((item, i) => (
                      <li key={i}>
                        <em>{item.student}</em> : {item.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {synthesis.callbacks.length > 0 && (
                <div className="qm-synth-block">
                  <p className="qm-synth-q">Parents à rappeler</p>
                  <ul>
                    {synthesis.callbacks.map((c, i) => (
                      <li key={i}>
                        Parent de <strong>{c.student}</strong> : {c.phone}
                        {c.email ? ` — ${c.email}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {responses.length > 0 && (
            <div className="qm-responses">
              <h3>Réponses une par une</h3>
              {responses.map((item) => (
                <div key={item.id} className="qm-response">
                  <button type="button" className="qm-response-head" onClick={() => setOpenResponse(openResponse === item.id ? null : item.id)}>
                    <strong>
                      {item.studentName || 'Réponse'}
                      {viewClass === 'all' && item.className ? ` · ${item.className}` : ''}
                    </strong>
                    <span className="qm-muted qm-small">{dateTime(item.createdAt)}</span>
                  </button>
                  {openResponse === item.id && (
                    <div className="qm-response-body">
                      {viewing.questions
                        .filter((q) => q.type !== 'info' && item.answers[q.id])
                        .map((q) => (
                          <div key={q.id} className="qm-answer">
                            <span className="qm-muted qm-small">{q.label}</span>
                            <div>{item.answers[q.id]}</div>
                          </div>
                        ))}
                      {canEdit && (
                        <button type="button" className="qm-link-danger" onClick={() => deleteResponse(item)}>
                          Supprimer cette réponse (doublon, erreur…)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---------------------- Éditeur des questions ---------------------- */}
      {editing && (
        <div className="qm-overlay" role="dialog" aria-modal="true">
          <div className="qm-modal">
            <div className="qm-modal-head">
              <h2>Modifier le questionnaire</h2>
              <button type="button" className="qm-close" onClick={() => setEditing(null)} aria-label="Fermer">
                <X size={18} />
              </button>
            </div>

            {editing.total > 0 && (
              <div className="notice" style={{ marginBottom: 12 }}>
                <AlertTriangle size={17} />
                <div>
                  {editing.total} parent{editing.total > 1 ? 's ont' : ' a'} déjà répondu. Tu peux corriger un intitulé, mais
                  évite de changer les réponses possibles : la synthèse ne compterait plus les anciennes réponses.
                </div>
              </div>
            )}

            <label className="qm-label">Titre</label>
            <input
              className="input"
              value={editing.title}
              maxLength={160}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />

            <div className="qm-dates">
              <div>
                <label className="qm-label">Début</label>
                <input
                  className="input"
                  type="date"
                  value={editing.startsOn || ''}
                  onChange={(e) => setEditing({ ...editing, startsOn: e.target.value || null })}
                />
              </div>
              <div>
                <label className="qm-label">Fin (facultatif, jour inclus)</label>
                <input
                  className="input"
                  type="date"
                  value={editing.endsOn || ''}
                  min={editing.startsOn || undefined}
                  onChange={(e) => setEditing({ ...editing, endsOn: e.target.value || null })}
                />
              </div>
            </div>

            <label className="qm-label">Texte d’introduction (une ligne vide = nouveau paragraphe)</label>
            <textarea
              className="input qm-textarea"
              rows={6}
              value={editing.intro}
              onChange={(e) => setEditing({ ...editing, intro: e.target.value })}
            />

            <h3 className="qm-h3">Questions</h3>
            <p className="qm-muted qm-small" style={{ marginTop: -4 }}>
              Par défaut, chaque question est posée à tous les parents. Coche « Seulement selon une réponse précédente » pour
              une question qui dépend d’une réponse (ex. « Souhaitez-vous adhérer ? » seulement si le parent a répondu « Non » à
              « êtes-vous adhérent ? »). On ne peut dépendre que d’une question à choix placée avant.
            </p>

            {editing.questions.map((q, index) => {
              const fixed = q.type === 'student' || q.type === 'class';
              const earlier = singleQuestions.filter((s) => editing.questions.indexOf(s) < index);
              const target = earlier.find((s) => s.id === q.showIf?.question);
              return (
                <div key={q.id} className="qm-q">
                  <div className="qm-q-head">
                    <span className="qm-q-num">{index + 1}</span>
                    <select
                      className="input qm-q-type"
                      value={q.type}
                      disabled={fixed}
                      onChange={(e) => {
                        const type = e.target.value as QuestionType;
                        updateQuestion(index, {
                          type,
                          options: type === 'single' ? q.options?.length ? q.options : ['Oui', 'Non'] : undefined,
                        });
                      }}
                    >
                      {QUESTION_TYPES.filter(
                        (t) =>
                          fixed ||
                          (t.value !== 'student' && t.value !== 'class') ||
                          !editing.questions.some((other) => other.type === t.value)
                      ).map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {target && (
                      <span className="qm-cond-badge" title="Question posée seulement selon une réponse précédente">
                        si « {q.showIf?.equals} » à la question {editing.questions.indexOf(target) + 1}
                      </span>
                    )}
                    <div className="qm-q-tools">
                      <button type="button" className="qm-icon" onClick={() => moveQuestion(index, -1)} disabled={index === 0} title="Monter">
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="qm-icon"
                        onClick={() => moveQuestion(index, 1)}
                        disabled={index === editing.questions.length - 1}
                        title="Descendre"
                      >
                        <ArrowDown size={15} />
                      </button>
                      {(
                        <button type="button" className="qm-icon qm-danger" onClick={() => removeQuestion(index)} title="Supprimer la question">
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="qm-q-grid">
                    <div>
                      <label className="qm-label">Partie (titre de bloc)</label>
                      <input className="input" value={q.section} maxLength={120} onChange={(e) => updateQuestion(index, { section: e.target.value })} />
                    </div>
                    <div>
                      <label className="qm-label">{q.type === 'info' ? 'Texte' : 'Question'}</label>
                      <input className="input" value={q.label} maxLength={400} onChange={(e) => updateQuestion(index, { label: e.target.value })} />
                    </div>
                  </div>

                  {q.type !== 'info' && (
                    <>
                      <label className="qm-label">Aide (petit texte en italique, facultatif)</label>
                      <input className="input" value={q.help || ''} maxLength={400} onChange={(e) => updateQuestion(index, { help: e.target.value })} />
                    </>
                  )}

                  {q.type === 'single' && (
                    <>
                      <label className="qm-label">Réponses possibles (une par ligne)</label>
                      <textarea
                        className="input qm-textarea"
                        rows={Math.max(3, (q.options || []).length + 1)}
                        value={(q.options || []).join('\n')}
                        onChange={(e) => updateQuestion(index, { options: e.target.value.split('\n') })}
                      />
                    </>
                  )}

                  {q.type === 'info' && (
                    <>
                      <label className="qm-label">Lien (bouton, facultatif)</label>
                      <input
                        className="input"
                        value={q.link || ''}
                        placeholder="https://…"
                        maxLength={500}
                        onChange={(e) => updateQuestion(index, { link: e.target.value })}
                      />
                    </>
                  )}

                  <div className="qm-q-options">
                    {!fixed && q.type !== 'info' && (
                      <label className="qm-check">
                        <input type="checkbox" checked={Boolean(q.required)} onChange={(e) => updateQuestion(index, { required: e.target.checked })} />
                        Obligatoire
                      </label>
                    )}
                    {!fixed && q.type !== 'info' && q.type !== 'email' && (
                      <label className="qm-check">
                        <input type="checkbox" checked={q.summary !== false} onChange={(e) => updateQuestion(index, { summary: e.target.checked })} />
                        Dans l’e-mail aux parents du conseil
                      </label>
                    )}
                    {!fixed && earlier.length > 0 && (
                      <label className="qm-check">
                        <input
                          type="checkbox"
                          checked={Boolean(target)}
                          onChange={(e) => {
                            // Par défaut : la question à choix juste avant celle-ci.
                            const closest = earlier[earlier.length - 1];
                            updateQuestion(index, {
                              showIf: e.target.checked && closest ? { question: closest.id, equals: closest.options?.find(Boolean) || '' } : null,
                            });
                          }}
                        />
                        Seulement selon une réponse précédente
                      </label>
                    )}
                  </div>

                  {!fixed && target && (
                    <div className="qm-cond">
                      <div className="qm-cond-line">
                        Cette question n’apparaît que si le parent a répondu
                        <select
                          className="input"
                          value={q.showIf?.equals || ''}
                          onChange={(e) => updateQuestion(index, { showIf: { question: target.id, equals: e.target.value } })}
                        >
                          {(target.options || []).filter(Boolean).map((o) => (
                            <option key={o} value={o}>
                              « {o} »
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="qm-cond-line">
                        à la question
                        <select
                          className="input qm-cond-question"
                          value={target.id}
                          onChange={(e) => {
                            const found = earlier.find((s) => s.id === e.target.value);
                            if (found) updateQuestion(index, { showIf: { question: found.id, equals: found.options?.find(Boolean) || '' } });
                          }}
                        >
                          {earlier.map((s) => (
                            <option key={s.id} value={s.id}>
                              {editing.questions.indexOf(s) + 1}. {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="qm-muted qm-small" style={{ margin: 0 }}>
                        Sinon, elle est cachée et le parent passe à la suite.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}

            <button type="button" className="btn" onClick={addQuestion}>
              <Plus size={14} />
              Ajouter une question
            </button>

            {editError && <div className="qm-error">{editError}</div>}

            <div className="qm-modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)} disabled={busy}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" onClick={saveEditor} disabled={busy}>
                {busy ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="qm-overlay" role="dialog" aria-modal="true">
          <div className="qm-modal qm-small-modal">
            <h2>Supprimer « {confirmDelete.title} » ?</h2>
            <p>
              Le questionnaire, ses {confirmDelete.total} réponse{confirmDelete.total > 1 ? 's' : ''} et l’historique des envois
              seront effacés <strong>définitivement</strong> : rien n’est gardé en archive.
            </p>
            {notSent(confirmDelete, classes).length > 0 && (
              <div className="qm-error">
                Attention : les remarques n’ont pas encore été envoyées aux parents du conseil pour{' '}
                {notSent(confirmDelete, classes).map((c) => c.name).join(', ')}.
              </div>
            )}
            {confirmDelete.state === 'open' && (
              <div className="qm-error">Ce questionnaire est encore ouvert : des parents sont peut-être en train de répondre.</div>
            )}
            <div className="qm-modal-actions">
              <button type="button" className="btn" onClick={() => setConfirmDelete(null)} disabled={busy}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary qm-danger-fill" onClick={() => remove(confirmDelete)} disabled={busy}>
                <Trash2 size={14} />
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        .qm-muted {
          color: var(--gipe-muted);
        }
        .qm-small {
          font-size: 12px;
        }
        .qm-create {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .qm-create {
          align-items: flex-end;
        }
        .qm-create > .input {
          flex: 1;
          min-width: 220px;
          max-width: 520px;
        }
        .qm-field .qm-label {
          margin-top: 0;
        }
        .qm-grow {
          flex: 2 1 320px;
          min-width: 220px;
        }
        .qm-from {
          flex: 1 1 240px;
          min-width: 200px;
        }
        .qm-done {
          display: flex;
          flex-wrap: nowrap !important;
          gap: 6px;
          align-items: center;
          flex-wrap: wrap;
          font-size: 13px;
          color: #7a4b00;
          background: #fff4e0;
          border-radius: 8px;
          padding: 6px 10px;
        }
        .qm-done svg {
          flex-shrink: 0;
        }
        .qm-danger-strong {
          border-color: #f3c4c4 !important;
          background: #fdecec !important;
        }
        .qm-dates {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .qm-list {
          display: grid;
          gap: 10px;
          margin-top: 12px;
        }
        .qm-item {
          display: flex;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
          padding: 14px;
          border: 1px solid var(--gipe-line);
          border-radius: 12px;
        }
        .qm-item-main {
          display: grid;
          gap: 6px;
          min-width: 240px;
          flex: 1;
        }
        .qm-item-title {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          align-items: center;
        }
        .qm-item-title strong {
          font-size: 16px;
        }
        .qm-item-actions {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
          align-items: flex-start;
        }
        .qm-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }
        .qm-chip {
          font-size: 12px;
          padding: 2px 8px;
          border-radius: 999px;
          background: #f3ede6;
        }
        .qm-danger {
          color: #b91c1c !important;
        }
        .qm-danger-fill {
          background: #b91c1c !important;
          border-color: #b91c1c !important;
        }
        .qm-synth {
          padding: 14px;
          border-radius: 12px;
          background: #fff8f0;
          margin-bottom: 16px;
        }
        .qm-synth h3,
        .qm-responses h3 {
          margin: 0 0 10px;
          font-size: 16px;
        }
        .qm-synth-block {
          margin-bottom: 14px;
        }
        .qm-synth-block ul {
          margin: 4px 0 0;
          padding-left: 18px;
          line-height: 1.5;
        }
        .qm-synth-q {
          font-weight: 700;
          margin: 0 0 6px;
        }
        .qm-bar-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 140px 90px;
          gap: 10px;
          align-items: center;
          font-size: 14px;
          margin-bottom: 3px;
        }
        .qm-bar {
          height: 10px;
          border-radius: 5px;
          background: #eadfd5;
          overflow: hidden;
        }
        .qm-bar span {
          display: block;
          height: 100%;
          background: var(--gipe-maroon, #8f211c);
        }
        .qm-bar-value {
          text-align: right;
          white-space: nowrap;
        }
        .qm-bilan-block {
          margin-bottom: 22px;
        }
        .qm-table-wrap {
          overflow-x: auto;
          border: 1px solid var(--gipe-line);
          border-radius: 10px;
        }
        .qm-bilan {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        .qm-bilan th,
        .qm-bilan td {
          padding: 7px 10px;
          border-bottom: 1px solid #f1e8e0;
          text-align: center;
          white-space: nowrap;
        }
        .qm-bilan th {
          background: #faf5f0;
          font-weight: 700;
          white-space: normal;
          min-width: 90px;
          vertical-align: bottom;
        }
        .qm-bilan th:first-child,
        .qm-bilan td:first-child {
          text-align: left;
          font-weight: 700;
          min-width: 0;
        }
        .qm-bilan-total td {
          font-weight: 700;
          border-bottom: 2px solid #d9c9bb;
        }
        .qm-response {
          border: 1px solid var(--gipe-line);
          border-radius: 10px;
          margin-bottom: 6px;
        }
        .qm-response-head {
          width: 100%;
          display: flex;
          justify-content: space-between;
          gap: 10px;
          padding: 10px 12px;
          border: 0;
          background: transparent;
          cursor: pointer;
          text-align: left;
          font: inherit;
          color: inherit;
        }
        .qm-response-body {
          padding: 0 12px 12px;
          display: grid;
          gap: 8px;
        }
        .qm-answer div {
          white-space: pre-wrap;
        }
        .qm-link-danger {
          justify-self: start;
          border: 0;
          background: transparent;
          color: #b91c1c;
          text-decoration: underline;
          cursor: pointer;
          padding: 0;
          font-size: 13px;
        }
        .qm-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(36, 28, 27, 0.45);
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 24px 16px;
          overflow: auto;
        }
        .qm-modal {
          width: min(860px, 100%);
          background: #fff;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
        }
        .qm-small-modal {
          width: min(480px, 100%);
          margin-top: 10vh;
        }
        .qm-small-modal h2 {
          margin: 0 0 10px;
          font-size: 19px;
        }
        .qm-modal-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
        }
        .qm-modal-head h2 {
          margin: 0;
          font-size: 20px;
        }
        .qm-close {
          border: 0;
          background: transparent;
          cursor: pointer;
          padding: 4px;
        }
        .qm-label {
          display: block;
          font-size: 12px;
          font-weight: 700;
          color: var(--gipe-muted);
          margin: 10px 0 4px;
        }
        .qm-textarea {
          width: 100%;
          resize: vertical;
          font-family: inherit;
          line-height: 1.45;
        }
        .qm-h3 {
          margin: 20px 0 10px;
          font-size: 17px;
        }
        .qm-q {
          border: 1px solid var(--gipe-line);
          border-radius: 12px;
          padding: 12px 14px;
          margin-bottom: 10px;
          background: #fffdf9;
        }
        .qm-q-head {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .qm-q-num {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          background: var(--gipe-maroon, #8f211c);
          color: #fff;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .qm-q-type {
          max-width: 260px;
        }
        .qm-q-tools {
          margin-left: auto;
          display: flex;
          gap: 4px;
        }
        .qm-icon {
          border: 1px solid var(--gipe-line);
          background: #fff;
          border-radius: 8px;
          padding: 5px 7px;
          cursor: pointer;
          display: inline-flex;
        }
        .qm-icon:disabled {
          opacity: 0.35;
          cursor: default;
        }
        .qm-q-grid {
          display: grid;
          grid-template-columns: 220px 1fr;
          gap: 8px;
        }
        .qm-q-options {
          display: flex;
          flex-wrap: wrap;
          gap: 8px 16px;
          align-items: center;
          margin-top: 10px;
          font-size: 13px;
        }
        .qm-check {
          display: inline-flex;
          gap: 6px;
          align-items: center;
          cursor: pointer;
        }
        .qm-cond {
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #eef4ff;
          border: 1px solid #d3e0f7;
          display: grid;
          gap: 8px;
          font-size: 14px;
        }
        .qm-cond-line {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        .qm-cond .input {
          width: auto;
          max-width: 100%;
          padding: 6px 8px;
          font-size: 14px;
        }
        .qm-cond .qm-cond-question {
          flex: 1 1 320px;
          min-width: 0;
        }
        .qm-cond-badge {
          font-size: 12px;
          padding: 3px 8px;
          border-radius: 999px;
          background: #eef4ff;
          color: #1e4fa3;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 260px;
        }
        .qm-error {
          margin: 12px 0 0;
          padding: 10px 12px;
          border-radius: 10px;
          background: #fdecec;
          color: #b91c1c;
          font-size: 14px;
        }
        .qm-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 16px;
        }
        @media (max-width: 720px) {
          .qm-cond-badge {
            display: none;
          }
          .qm-cond .qm-cond-question {
            flex-basis: 100%;
          }
          .qm-q-grid {
            grid-template-columns: 1fr;
          }
          .qm-bar-row {
            grid-template-columns: 1fr 90px;
          }
          .qm-bar {
            display: none;
          }
        }
      `}</style>
    </main>
  );
}
