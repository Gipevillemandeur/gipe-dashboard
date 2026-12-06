'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Users, X } from 'lucide-react';

/*
 * Fenêtre « Contacts Gmail » (page Adhérents).
 * Chaque adhérent est envoyé automatiquement vers Gmail à
 * l'enregistrement ; cette fenêtre montre l'état et permet
 * d'envoyer ceux qui restent (ou de tout renvoyer).
 */

type Status = {
  ready: boolean;
  connected: boolean;
  account?: string | null;
  total?: number;
  pending?: number;
  groups?: string[];
  accessProblem?: string | null;
};

export default function GmailContacts({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; remaining: number } | null>(null);
  const [problems, setProblems] = useState<{ name: string; message: string }[]>([]);
  const [message, setMessage] = useState('');

  async function load() {
    try {
      const response = await fetch('/api/adherents/contacts-gmail', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Impossible de lire l’état des contacts Gmail.');
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function run(first: 'sync' | 'resync') {
    if (running) return;
    setRunning(true);
    setError('');
    setMessage('');
    setProblems([]);

    let action: 'sync' | 'resync' = first;
    let total = 0;
    const issues: { name: string; message: string }[] = [];
    // Celles en échec pendant cet envoi : on passe aux suivantes, elles restent « à envoyer ».
    const skip: string[] = [];

    try {
      for (let round = 0; round < 100; round++) {
        const response = await fetch('/api/adherents/contacts-gmail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, skip }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || 'Envoi vers Gmail impossible.');

        action = 'sync';
        total += Number(data.done || 0);
        issues.push(...(data.errors || []));
        for (const failed of data.errors || []) if (failed.membershipId) skip.push(failed.membershipId);
        setProgress({ done: total, remaining: Number(data.remaining || 0) });
        setProblems([...issues]);

        if (!data.remaining || (!data.done && !(data.errors || []).length)) break;
      }

      setMessage(
        total > 0
          ? `${total} adhérent${total > 1 ? 's' : ''} envoyé${total > 1 ? 's' : ''} vers Gmail.${
              issues.length ? ` ${issues.length} n’ont pas pu partir : reclique sur « Envoyer vers Gmail » dans une minute.` : ''
            }`
          : issues.length
            ? 'Aucun envoi réussi : reclique sur « Envoyer vers Gmail » dans une minute.'
            : 'Rien à envoyer : tout est déjà à jour.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi vers Gmail impossible.');
    } finally {
      setRunning(false);
      void load();
    }
  }

  const pending = status?.pending ?? 0;

  return (
    <div className="gc-backdrop" role="dialog" aria-modal="true">
      <div className="card gc-dialog">
        <div className="gc-head">
          <div>
            <div className="eyebrow">Adhérents</div>
            <h2>Contacts Gmail</h2>
            <p>Chaque adhérent est ajouté automatiquement aux contacts du compte Google du GIPE.</p>
          </div>
          <button type="button" className="btn gc-close" onClick={onClose} disabled={running} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        {!status && !error && (
          <p className="gc-muted">
            <Loader2 size={15} className="gc-spin" /> Chargement…
          </p>
        )}

        {status && !status.ready && (
          <div className="gc-warn">
            <AlertTriangle size={16} />
            Lance d’abord <strong>migration_contacts_v1.sql</strong> dans Supabase (SQL Editor).
          </div>
        )}

        {status && status.ready && !status.connected && (
          <div className="gc-warn">
            <AlertTriangle size={16} />
            Le compte Google n’est pas relié : le Président doit le connecter dans <strong>Docs Drive</strong>.
          </div>
        )}

        {status?.accessProblem && (
          <div className="gc-warn">
            <AlertTriangle size={16} />
            {status.accessProblem}
          </div>
        )}

        {status && status.ready && status.connected && (
          <>
            <div className="gc-stats">
              <div>
                <strong>{status.account || 'Compte Google du GIPE'}</strong>
                <span>Compte utilisé</span>
              </div>
              <div>
                <strong>{(status.total ?? 0) - pending} / {status.total ?? 0}</strong>
                <span>Adhérents dans Gmail</span>
              </div>
            </div>

            <div className="gc-groups">
              <span className="gc-label">Groupes de l’année dans Gmail</span>
              {status.groups && status.groups.length > 0 ? (
                <div className="gc-chips">
                  {status.groups.map((name) => (
                    <span key={name} className="gc-chip">
                      <Users size={12} /> {name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="gc-muted">Pas encore de groupe : ils seront créés au premier envoi.</p>
              )}
            </div>

            <p className="gc-note">
              Les groupes (« Adhérents GIPE » et un par classe) sont supprimés à la clôture de l’année ; les contacts,
              eux, restent dans Gmail. Un contact déjà présent (même e-mail) est réutilisé, jamais dupliqué.
            </p>
          </>
        )}

        {progress && running && (
          <p className="gc-muted">
            <Loader2 size={15} className="gc-spin" /> {progress.done} envoyé{progress.done > 1 ? 's' : ''}… encore{' '}
            {progress.remaining}
          </p>
        )}

        {message && (
          <div className="gc-ok">
            <CheckCircle2 size={16} /> {message}
          </div>
        )}

        {error && (
          <div className="gc-error">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {problems.length > 0 && (
          <ul className="gc-problems">
            {problems.map((problem, index) => (
              <li key={index}>
                <strong>{problem.name}</strong> : {problem.message}
              </li>
            ))}
          </ul>
        )}

        <div className="gc-foot">
          {status?.ready && status.connected && (
            <button type="button" className="btn" onClick={() => void run('resync')} disabled={running}>
              <RefreshCw size={14} /> Tout renvoyer
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void run('sync')}
            disabled={running || !status?.ready || !status?.connected || Boolean(status?.accessProblem) || pending === 0}
          >
            {running ? <Loader2 size={14} className="gc-spin" /> : <Users size={14} />}
            {pending > 0 ? `Envoyer vers Gmail (${pending})` : 'Tout est à jour'}
          </button>
        </div>
      </div>

      <style jsx global>{`
        .gc-backdrop {
          position: fixed;
          inset: 0;
          z-index: 70;
          background: rgba(36, 28, 27, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .gc-dialog {
          width: min(560px, 100%);
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          padding: 22px !important;
          display: grid;
          gap: 14px;
        }
        .gc-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
        }
        .gc-head h2 {
          margin: 4px 0;
          font-size: 19px;
        }
        .gc-head p {
          margin: 0;
          font-size: 13px;
          color: #756a67;
        }
        .gc-close {
          align-self: flex-start;
        }
        .gc-stats {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .gc-stats > div {
          border: 1px solid #eadfd5;
          border-radius: 11px;
          padding: 10px 12px;
          background: #fffdf9;
          display: grid;
          gap: 3px;
          min-width: 0;
        }
        .gc-stats strong {
          font-size: 14px;
          overflow-wrap: anywhere;
        }
        .gc-stats span,
        .gc-label {
          font-size: 12px;
          color: #756a67;
        }
        .gc-groups {
          display: grid;
          gap: 6px;
        }
        .gc-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .gc-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 12px;
          font-weight: 700;
          padding: 4px 9px;
          border-radius: 999px;
          background: #eef3fb;
          color: #1e4f8a;
        }
        .gc-note,
        .gc-muted {
          margin: 0;
          font-size: 12.5px;
          color: #756a67;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .gc-warn,
        .gc-error,
        .gc-ok {
          display: flex;
          gap: 8px;
          align-items: flex-start;
          font-size: 13px;
          border-radius: 9px;
          padding: 10px 12px;
        }
        .gc-warn {
          background: #fff4e0;
          color: #8a5200;
        }
        .gc-error {
          background: #fdecec;
          color: #b91c1c;
        }
        .gc-ok {
          background: #e9f7ef;
          color: #176b35;
        }
        .gc-warn svg,
        .gc-error svg,
        .gc-ok svg {
          flex-shrink: 0;
          margin-top: 1px;
        }
        .gc-problems {
          margin: 0;
          padding-left: 18px;
          font-size: 12.5px;
          color: #8a5200;
        }
        .gc-foot {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          flex-wrap: wrap;
        }
        .gc-foot .btn {
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          gap: 6px !important;
        }
        .gc-spin {
          animation: gc-spin 1s linear infinite;
        }
        @keyframes gc-spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 520px) {
          .gc-stats {
            grid-template-columns: 1fr;
          }
          .gc-foot .btn {
            flex: 1 1 100%;
            justify-content: center;
          }
        }
      `}</style>
    </div>
  );
}
