'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Link2, Loader2, Plus, RefreshCw, X } from 'lucide-react';

/*
 * Fenêtre « Importer HelloAsso » (Trésorerie).
 * Lit les paiements HelloAsso pas encore importés et les classe :
 *   Nouveaux · Déjà saisis · À vérifier.
 * Rien n'est enregistré avant le clic sur « Importer ».
 */

type Action = 'create' | 'complete' | 'link' | 'replace' | 'ignore';

type Child = { lastName: string; firstName: string; classText: string; classId: string | null; nameGuessed: boolean };

type Row = {
  itemId: number;
  kind: 'membership' | 'income';
  group: 'new' | 'existing' | 'check';
  reasons: string[];
  actions: Action[];
  defaultAction: Action | null;
  amount: number;
  paidAt: string | null;
  tierName: string;
  parent: { lastName: string; firstName: string; email: string; phone: string; address: string };
  children: Child[];
  council: string;
  renewalOf: string | null;
  membership: { id: string; label: string; detail: string } | null;
  transaction: { id: string; label: string; amount: number; date: string } | null;
};

type Decision = {
  action: Action | null;
  parent: Row['parent'];
  children: Child[];
  council: string;
};

const ACTION_LABELS: Record<Action, string> = {
  create: 'Ajouter',
  complete: 'Ajouter le paiement',
  link: 'Relier (rien n’est ajouté)',
  replace: 'Remplacer la recette par l’adhésion',
  ignore: 'Écarter',
};

const COUNCIL_LABELS: Record<string, string> = {
  no: 'Conseils : non',
  child_class: 'Conseils : classe de son enfant',
  all_classes: 'Conseils : toute classe',
};

function money(value: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value);
}

function dateFr(value: string | null) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR') : '—';
}

export default function HelloAssoImport({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [configured, setConfigured] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [alreadyImported, setAlreadyImported] = useState(0);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<{ itemId: number; ok: boolean; message: string }[] | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    setResults(null);

    try {
      const response = await fetch('/api/tresorerie/helloasso', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Impossible de lire HelloAsso.');

      setConfigured(data.configured !== false);
      setRows(data.rows || []);
      setClasses(data.classes || []);
      setAlreadyImported(Number(data.alreadyImported || 0));

      const next: Record<number, Decision> = {};
      for (const row of (data.rows || []) as Row[]) {
        next[row.itemId] = {
          action: row.defaultAction,
          parent: { ...row.parent },
          children: row.children.map((child) => ({ ...child })),
          council: row.council,
        };
      }
      setDecisions(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire HelloAsso.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const groups = useMemo(
    () => ({
      check: rows.filter((row) => row.group === 'check'),
      new: rows.filter((row) => row.group === 'new'),
      existing: rows.filter((row) => row.group === 'existing'),
    }),
    [rows]
  );

  const chosen = rows.filter((row) => decisions[row.itemId]?.action);
  const toAdd = chosen.filter((row) => ['create', 'complete', 'replace'].includes(decisions[row.itemId].action as string));
  const totalAdded = toAdd.reduce((sum, row) => sum + row.amount, 0);

  function update(itemId: number, change: Partial<Decision>) {
    setDecisions((current) => ({ ...current, [itemId]: { ...current[itemId], ...change } }));
  }

  function updateChild(itemId: number, index: number, change: Partial<Child>) {
    setDecisions((current) => {
      const decision = current[itemId];
      const children = decision.children.map((child, i) => (i === index ? { ...child, ...change } : child));
      return { ...current, [itemId]: { ...decision, children } };
    });
  }

  async function apply() {
    if (chosen.length === 0 || saving) return;
    setSaving(true);
    setError('');

    try {
      const response = await fetch('/api/tresorerie/helloasso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decisions: chosen.map((row) => {
            const decision = decisions[row.itemId];
            return {
              itemId: row.itemId,
              action: decision.action,
              parent: decision.parent,
              children: decision.children.map((child) => ({
                lastName: child.lastName,
                firstName: child.firstName,
                classId: child.classId,
              })),
              council: decision.council,
            };
          }),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Import impossible.');

      setResults(data.results || []);

      if (!data.failed) {
        onDone(
          `${data.done} paiement${data.done > 1 ? 's' : ''} HelloAsso traité${data.done > 1 ? 's' : ''}. Les nouveaux sont dans « HelloAsso à recevoir ».`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import impossible.');
    } finally {
      setSaving(false);
    }
  }

  function renderRow(row: Row) {
    const decision = decisions[row.itemId];
    if (!decision) return null;
    const editable =
      row.kind === 'membership' && ['create', 'replace'].includes(String(decision.action || (row.group === 'check' ? 'create' : '')));
    const showEditor = editable && (row.group === 'check' || row.children.some((c) => !c.classId));

    return (
      <article key={row.itemId} className={`ha-row ha-row-${row.group}`}>
        <div className="ha-row-head">
          <div className="ha-row-who">
            <strong>
              {row.parent.lastName.toUpperCase()} {row.parent.firstName}
            </strong>
            <span>
              {row.kind === 'income' ? row.tierName || 'Paiement' : 'Adhésion'} · payé le {dateFr(row.paidAt)}
              {row.renewalOf && <em className="ha-tag">Renouvellement</em>}
            </span>
          </div>
          <div className="ha-row-amount">{money(row.amount)}</div>
        </div>

        {row.kind === 'membership' && !showEditor && row.children.length > 0 && (
          <div className="ha-children">
            {row.children.map((child, index) => (
              <span key={index} className="ha-chip">
                {child.firstName} {child.lastName}
                {child.classId ? ` · ${classes.find((c) => c.id === child.classId)?.name || ''}` : ''}
              </span>
            ))}
            <span className="ha-chip ha-chip-soft">{COUNCIL_LABELS[row.council] || ''}</span>
          </div>
        )}

        {row.membership && (
          <p className="ha-note">
            <Link2 size={13} /> Dans le dashboard : <strong>{row.membership.label}</strong>, {row.membership.detail}.
          </p>
        )}

        {row.reasons.length > 0 && (
          <ul className="ha-reasons">
            {row.reasons.map((reason, index) => (
              <li key={index}>
                <AlertTriangle size={13} />
                {reason}
              </li>
            ))}
          </ul>
        )}

        {showEditor && (
          <div className="ha-editor">
            <div className="ha-editor-line">
              <label>
                Nom du parent
                <input
                  className="input"
                  value={decision.parent.lastName}
                  onChange={(event) => update(row.itemId, { parent: { ...decision.parent, lastName: event.target.value } })}
                />
              </label>
              <label>
                Prénom du parent
                <input
                  className="input"
                  value={decision.parent.firstName}
                  onChange={(event) => update(row.itemId, { parent: { ...decision.parent, firstName: event.target.value } })}
                />
              </label>
            </div>
            {decision.children.map((child, index) => (
              <div className="ha-editor-line ha-editor-child" key={index}>
                <label>
                  Nom de l’enfant {decision.children.length > 1 ? index + 1 : ''}
                  <input
                    className="input"
                    value={child.lastName}
                    onChange={(event) => updateChild(row.itemId, index, { lastName: event.target.value, nameGuessed: false })}
                  />
                </label>
                <label>
                  Prénom
                  <input
                    className="input"
                    value={child.firstName}
                    onChange={(event) => updateChild(row.itemId, index, { firstName: event.target.value, nameGuessed: false })}
                  />
                </label>
                <label>
                  Classe {child.classText ? <small>(écrit : « {child.classText} »)</small> : null}
                  <select
                    className="select"
                    value={child.classId || ''}
                    onChange={(event) => updateChild(row.itemId, index, { classId: event.target.value || null })}
                  >
                    <option value="">— Choisir —</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </div>
        )}

        <div className="ha-actions" role="radiogroup" aria-label="Que faire de ce paiement ?">
          {row.actions.map((action) => (
            <button
              key={action}
              type="button"
              role="radio"
              aria-checked={decision.action === action}
              className={`ha-action ha-action-${action} ${decision.action === action ? 'is-active' : ''}`}
              onClick={() => update(row.itemId, { action: decision.action === action ? null : action })}
            >
              {decision.action === action && <CheckCircle2 size={13} />}
              {action === 'complete' && row.membership ? ACTION_LABELS.complete : ACTION_LABELS[action]}
            </button>
          ))}
        </div>
      </article>
    );
  }

  function section(title: string, hint: string, list: Row[], tone: string) {
    if (list.length === 0) return null;
    return (
      <section className="ha-section">
        <h3 className={`ha-section-title ha-tone-${tone}`}>
          {title} <span>{list.length}</span>
        </h3>
        <p className="ha-section-hint">{hint}</p>
        <div className="ha-list">{list.map(renderRow)}</div>
      </section>
    );
  }

  return (
    <div className="ha-backdrop" role="dialog" aria-modal="true">
      <div className="card ha-dialog">
        <div className="ha-head">
          <div>
            <div className="eyebrow">Trésorerie</div>
            <h2>Importer les paiements HelloAsso</h2>
            <p>Rien n’est enregistré tant que tu n’as pas cliqué sur « Importer ».</p>
          </div>
          <button type="button" className="btn ha-close" onClick={onClose} disabled={saving} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="ha-body">
          {loading ? (
            <div className="ha-empty">
              <Loader2 size={26} className="ha-spin" />
              <p>Lecture des paiements HelloAsso…</p>
            </div>
          ) : !configured ? (
            <div className="ha-empty">
              <AlertTriangle size={26} />
              <p>
                HelloAsso n’est pas encore relié : ajoute <strong>HELLOASSO_CLIENT_ID</strong> et{' '}
                <strong>HELLOASSO_CLIENT_SECRET</strong> dans Vercel (HelloAsso → Intégrations et API).
              </p>
            </div>
          ) : error && rows.length === 0 ? (
            <div className="ha-empty">
              <AlertTriangle size={26} />
              <p>{error}</p>
              <button type="button" className="btn" onClick={() => void load()}>
                <RefreshCw size={14} /> Réessayer
              </button>
            </div>
          ) : results ? (
            <div className="ha-results">
              {results.map((result) => (
                <div key={result.itemId} className={`ha-result ${result.ok ? 'is-ok' : 'is-error'}`}>
                  {result.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  {result.message}
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="ha-empty">
              <CheckCircle2 size={26} />
              <p>
                Tout est à jour : aucun nouveau paiement HelloAsso.
                {alreadyImported > 0 ? ` (${alreadyImported} déjà importé${alreadyImported > 1 ? 's' : ''})` : ''}
              </p>
            </div>
          ) : (
            <>
              <div className="ha-summary">
                <span className="ha-pill ha-tone-check">{groups.check.length} à vérifier</span>
                <span className="ha-pill ha-tone-new">{groups.new.length} nouveau{groups.new.length > 1 ? 'x' : ''}</span>
                <span className="ha-pill ha-tone-existing">
                  {groups.existing.length} déjà saisi{groups.existing.length > 1 ? 's' : ''}
                </span>
                {alreadyImported > 0 && <span className="ha-pill">{alreadyImported} déjà importé{alreadyImported > 1 ? 's' : ''}</span>}
              </div>

              {error && <div className="ha-error">{error}</div>}

              {section(
                'À vérifier',
                'Choisis quoi faire pour chacun ; sans choix, il sera reproposé au prochain import.',
                groups.check,
                'check'
              )}
              {section('Nouveaux', 'Seront ajoutés dans Adhérents et dans la Trésorerie.', groups.new, 'new')}
              {section(
                'Déjà saisis',
                'Déjà dans le dashboard : ils sont simplement reliés à HelloAsso (aucun doublon).',
                groups.existing,
                'existing'
              )}
            </>
          )}
        </div>

        <div className="ha-foot">
          {results ? (
            <>
              <button type="button" className="btn" onClick={() => void load()}>
                <RefreshCw size={14} /> Recharger
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Fermer
              </button>
            </>
          ) : (
            <>
              <span className="ha-foot-info">
                {chosen.length} choisi{chosen.length > 1 ? 's' : ''}
                {totalAdded > 0 ? ` · ${money(totalAdded)} ajoutés en recettes` : ''}
              </span>
              <button type="button" className="btn" onClick={onClose} disabled={saving}>
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void apply()}
                disabled={saving || loading || chosen.length === 0}
              >
                {saving ? <Loader2 size={14} className="ha-spin" /> : <Plus size={14} />}
                {saving ? 'Import…' : `Importer (${chosen.length})`}
              </button>
            </>
          )}
        </div>
      </div>

      <style jsx global>{`
        .ha-backdrop {
          position: fixed;
          inset: 0;
          z-index: 70;
          background: rgba(36, 28, 27, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .ha-dialog {
          width: min(860px, 100%);
          max-height: calc(100vh - 32px);
          display: flex;
          flex-direction: column;
          padding: 0 !important;
          overflow: hidden;
        }
        .ha-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 20px 22px 14px;
          border-bottom: 1px solid #eee2d7;
        }
        .ha-head h2 {
          margin: 4px 0 4px;
          font-size: 19px;
        }
        .ha-head p {
          margin: 0;
          font-size: 13px;
          color: #756a67;
        }
        .ha-close {
          align-self: flex-start;
        }
        .ha-body {
          padding: 16px 22px;
          overflow-y: auto;
          flex: 1;
          display: grid;
          gap: 16px;
          align-content: start;
        }
        .ha-empty {
          display: grid;
          justify-items: center;
          gap: 10px;
          text-align: center;
          padding: 36px 12px;
          color: #6b5d57;
        }
        .ha-empty p {
          margin: 0;
          max-width: 520px;
          line-height: 1.5;
        }
        .ha-summary {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .ha-pill {
          font-size: 12px;
          font-weight: 700;
          padding: 5px 10px;
          border-radius: 999px;
          background: #f3ede6;
          color: #6b5d57;
        }
        .ha-tone-check.ha-pill {
          background: #fff4e0;
          color: #9a5b00;
        }
        .ha-tone-new.ha-pill {
          background: #e9f7ef;
          color: #176b35;
        }
        .ha-tone-existing.ha-pill {
          background: #eef3fb;
          color: #1e4f8a;
        }
        .ha-error {
          font-size: 13px;
          color: #b91c1c;
          background: #fdecec;
          border: 1px solid #f3c6c6;
          border-radius: 9px;
          padding: 9px 11px;
        }
        .ha-section {
          display: grid;
          gap: 6px;
        }
        .ha-section-title {
          margin: 0;
          font-size: 15px;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .ha-section-title span {
          font-size: 12px;
          padding: 1px 8px;
          border-radius: 999px;
          background: #f3ede6;
        }
        .ha-section-hint {
          margin: 0 0 4px;
          font-size: 12.5px;
          color: #756a67;
        }
        .ha-list {
          display: grid;
          gap: 8px;
        }
        .ha-row {
          border: 1px solid #eadfd5;
          border-left-width: 4px;
          border-radius: 11px;
          padding: 12px 14px;
          background: #fffdf9;
          display: grid;
          gap: 8px;
          min-width: 0;
        }
        .ha-row-check {
          border-left-color: #e0a030;
        }
        .ha-row-new {
          border-left-color: #2f9e5b;
        }
        .ha-row-existing {
          border-left-color: #5b8bd0;
        }
        .ha-row-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: flex-start;
        }
        .ha-row-who {
          display: grid;
          gap: 2px;
          min-width: 0;
        }
        .ha-row-who strong {
          font-size: 14px;
        }
        .ha-row-who span {
          font-size: 12px;
          color: #756a67;
        }
        .ha-tag {
          font-style: normal;
          margin-left: 6px;
          font-size: 11px;
          font-weight: 700;
          color: #1e4f8a;
          background: #eef3fb;
          padding: 1px 6px;
          border-radius: 6px;
        }
        .ha-row-amount {
          font-weight: 800;
          color: #166534;
          white-space: nowrap;
        }
        .ha-children {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .ha-chip {
          font-size: 12px;
          padding: 3px 8px;
          border-radius: 7px;
          background: #fff;
          border: 1px solid #eadfd5;
        }
        .ha-chip-soft {
          color: #756a67;
          background: transparent;
        }
        .ha-note {
          margin: 0;
          font-size: 12.5px;
          line-height: 1.45;
          color: #4b403d;
        }
        .ha-note svg {
          vertical-align: -2px;
          margin-right: 4px;
        }
        .ha-reasons {
          margin: 0;
          padding: 0;
          list-style: none;
          display: grid;
          gap: 4px;
        }
        .ha-reasons li {
          font-size: 12.5px;
          color: #8a5200;
          display: flex;
          gap: 6px;
          align-items: flex-start;
        }
        .ha-reasons svg {
          flex-shrink: 0;
          margin-top: 2px;
        }
        .ha-editor {
          display: grid;
          gap: 8px;
          padding: 10px;
          border-radius: 9px;
          background: #fff;
          border: 1px dashed #e2d5c8;
        }
        .ha-editor-line {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        .ha-editor-child {
          grid-template-columns: 1fr 1fr 1fr;
        }
        .ha-editor label {
          display: grid;
          gap: 3px;
          font-size: 11.5px;
          font-weight: 700;
          color: #6b5d57;
          min-width: 0;
        }
        .ha-editor label small {
          font-weight: 400;
        }
        .ha-editor .input,
        .ha-editor .select {
          width: 100%;
          min-width: 0;
          padding: 7px 9px;
          font-size: 13px;
        }
        .ha-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .ha-action {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          border: 1px solid #e2d5c8;
          background: #fff;
          border-radius: 8px;
          padding: 6px 10px;
          font-size: 12.5px;
          font-weight: 700;
          color: #6b5d57;
          cursor: pointer;
        }
        .ha-action:hover {
          background: #f8f3ee;
        }
        .ha-action.is-active {
          background: #8f211c;
          border-color: #8f211c;
          color: #fff;
        }
        .ha-action-ignore.is-active {
          background: #6b5d57;
          border-color: #6b5d57;
        }
        .ha-results {
          display: grid;
          gap: 6px;
        }
        .ha-result {
          display: flex;
          gap: 8px;
          align-items: flex-start;
          font-size: 13px;
          padding: 8px 10px;
          border-radius: 8px;
        }
        .ha-result.is-ok {
          background: #e9f7ef;
          color: #176b35;
        }
        .ha-result.is-error {
          background: #fdecec;
          color: #b91c1c;
        }
        .ha-foot {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          flex-wrap: wrap;
          padding: 14px 22px;
          border-top: 1px solid #eee2d7;
          background: #fffdf9;
        }
        .ha-foot .btn {
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          gap: 6px !important;
        }
        .ha-foot-info {
          margin-right: auto;
          font-size: 12.5px;
          color: #6b5d57;
        }
        .ha-spin {
          animation: ha-spin 1s linear infinite;
        }
        @keyframes ha-spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 640px) {
          .ha-editor-line,
          .ha-editor-child {
            grid-template-columns: 1fr;
          }
          .ha-head,
          .ha-body,
          .ha-foot {
            padding-left: 14px;
            padding-right: 14px;
          }
          .ha-foot-info {
            flex-basis: 100%;
          }
        }
      `}</style>
    </div>
  );
}
