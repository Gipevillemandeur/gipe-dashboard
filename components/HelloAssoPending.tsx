'use client';

import { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Loader2, Undo2 } from 'lucide-react';

/*
 * Onglet « HelloAsso à recevoir » (Trésorerie).
 * Comme les chèques : un paiement en ligne compte sur le compte
 * bancaire seulement quand HelloAsso a versé l'argent.
 */

export type PendingTransaction = {
  id: string;
  date: string;
  label: string;
  amount: number;
  account: string;
  paymentMethod: string | null;
  depositedAt: string | null;
  note: string | null;
  helloassoPayout?: { date: string; id: number | null } | null;
};

function money(value: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value);
}

function dateFr(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR');
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export default function HelloAssoPending({
  transactions,
  canEdit,
  ready,
  search,
  onChanged,
  onMessage,
}: {
  transactions: PendingTransaction[];
  canEdit: boolean;
  ready: boolean;
  search: string;
  onChanged: () => Promise<void> | void;
  onMessage: (text: string, ok: boolean) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const matches = (item: PendingTransaction) => !query || item.label.toLowerCase().includes(query);

  const pending = useMemo(
    () => transactions.filter((t) => t.account === 'helloasso' && matches(t)).sort((a, b) => a.date.localeCompare(b.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, query]
  );

  // Versements déjà faits par HelloAsso (date connue) : à confirmer d'un clic.
  const payouts = useMemo(() => {
    const groups = new Map<string, PendingTransaction[]>();
    for (const item of pending) {
      if (!item.helloassoPayout?.date) continue;
      const key = item.helloassoPayout.date;
      groups.set(key, [...(groups.get(key) || []), item]);
    }
    return [...groups.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([payoutDate, items]) => ({ payoutDate, items, total: round2(items.reduce((s, i) => s + i.amount, 0)) }));
  }, [pending]);

  const waiting = pending.filter((item) => !item.helloassoPayout?.date);

  const received = useMemo(() => {
    const groups = new Map<string, PendingTransaction[]>();
    for (const item of transactions) {
      if (item.paymentMethod !== 'online' || !item.depositedAt || !matches(item)) continue;
      groups.set(item.depositedAt, [...(groups.get(item.depositedAt) || []), item]);
    }
    return [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([depositDate, items]) => ({ depositDate, items, total: round2(items.reduce((s, i) => s + i.amount, 0)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, query]);

  const totalPending = round2(pending.reduce((s, i) => s + i.amount, 0));
  const selectedTotal = round2(waiting.filter((i) => selected.has(i.id)).reduce((s, i) => s + i.amount, 0));

  async function markReceived(ids: string[], depositDate: string, key: string) {
    if (ids.length === 0 || busy) return;
    setBusy(key);
    try {
      const response = await fetch('/api/tresorerie', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'deposit', account: 'helloasso', ids, depositDate }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Impossible d’enregistrer le versement.');
      onMessage(
        `Versement HelloAsso du ${dateFr(depositDate)} enregistré : ${data.count} paiement${data.count > 1 ? 's' : ''} (${money(data.total)}) passent sur le compte bancaire.`,
        true
      );
      setSelected(new Set());
      await onChanged();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Impossible d’enregistrer le versement.', false);
    } finally {
      setBusy(null);
    }
  }

  async function cancel(item: PendingTransaction) {
    if (busy) return;
    setBusy(`undo-${item.id}`);
    try {
      const response = await fetch('/api/tresorerie', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'undeposit', id: item.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Annulation impossible.');
      onMessage(`« ${item.label} » est de nouveau dans « HelloAsso à recevoir ».`, true);
      await onChanged();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Annulation impossible.', false);
    } finally {
      setBusy(null);
    }
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="hap">
      {pending.length === 0 ? (
        <div className="hap-empty">
          <CheckCircle2 size={34} style={{ opacity: 0.35 }} />
          <h3>Rien à recevoir</h3>
          <p>Tous les paiements HelloAsso sont arrivés sur le compte bancaire.</p>
        </div>
      ) : (
        <>
          <p className="hap-total">
            {pending.length} paiement{pending.length > 1 ? 's' : ''} en attente · <strong>{money(totalPending)}</strong>
          </p>

          {payouts.map((group) => (
            <div key={group.payoutDate} className="hap-payout">
              <div className="hap-payout-head">
                <div>
                  <strong>HelloAsso a versé l’argent le {dateFr(group.payoutDate)}</strong>
                  <span>
                    {group.items.length} paiement{group.items.length > 1 ? 's' : ''} · {money(group.total)} — vérifie qu’il apparaît
                    sur le relevé bancaire.
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!ready || Boolean(busy)}
                    onClick={() => void markReceived(group.items.map((i) => i.id), group.payoutDate, group.payoutDate)}
                  >
                    {busy === group.payoutDate ? <Loader2 size={14} className="hap-spin" /> : <Building2 size={14} />}
                    Versement reçu
                  </button>
                )}
              </div>
              <div className="hap-lines">
                {group.items.map((item) => (
                  <div key={item.id} className="hap-line">
                    <span>{dateFr(item.date)}</span>
                    <span className="hap-label">{item.label}</span>
                    <span className="hap-amount">{money(item.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {waiting.length > 0 && (
            <div className="hap-waiting">
              <h4>
                {payouts.length > 0 ? 'Pas encore versés par HelloAsso' : 'En attente du versement HelloAsso'}
              </h4>
              <div className="hap-lines">
                {waiting.map((item) => (
                  <label key={item.id} className={`hap-line ${selected.has(item.id) ? 'is-checked' : ''}`}>
                    {canEdit && (
                      <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
                    )}
                    <span>{dateFr(item.date)}</span>
                    <span className="hap-label">{item.label}</span>
                    <span className="hap-amount">{money(item.amount)}</span>
                  </label>
                ))}
              </div>

              {canEdit && (
                <div className="hap-bar">
                  <span>
                    <strong>{selected.size}</strong> coché{selected.size > 1 ? 's' : ''} · <strong>{money(selectedTotal)}</strong>
                  </span>
                  <label>
                    Versement reçu le
                    <input type="date" className="input" value={date} onChange={(event) => setDate(event.target.value)} />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!ready || Boolean(busy) || selected.size === 0 || !date}
                    onClick={() => void markReceived([...selected], date, 'manual')}
                  >
                    {busy === 'manual' ? <Loader2 size={14} className="hap-spin" /> : <Building2 size={14} />}
                    Versement reçu
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <p className="hap-help">
        HelloAsso verse l’argent sur le compte du GIPE quelques jours après chaque paiement. Le bouton « HelloAsso » (en haut)
        met à jour les dates de versement.
      </p>

      {received.length > 0 && (
        <div className="hap-received">
          <h4>Versements reçus</h4>
          {received.map((group) => (
            <details key={group.depositDate} className="hap-received-group">
              <summary>
                <span>Versement du {dateFr(group.depositDate)}</span>
                <span>
                  {group.items.length} paiement{group.items.length > 1 ? 's' : ''} · <strong>{money(group.total)}</strong>
                </span>
              </summary>
              {group.items.map((item) => (
                <div key={item.id} className="hap-line">
                  <span>{dateFr(item.date)}</span>
                  <span className="hap-label">{item.label}</span>
                  <span className="hap-amount">{money(item.amount)}</span>
                  {canEdit ? (
                    <button
                      type="button"
                      className="btn hap-undo"
                      disabled={Boolean(busy)}
                      onClick={() => void cancel(item)}
                      title="Annuler : remettre ce paiement « à recevoir »"
                    >
                      <Undo2 size={13} />
                      Annuler
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </details>
          ))}
        </div>
      )}

      <style jsx global>{`
        .hap {
          display: grid;
          gap: 14px;
          margin-top: 12px;
        }
        .hap-empty {
          display: grid;
          justify-items: center;
          text-align: center;
          padding: 26px 10px;
        }
        .hap-empty h3 {
          margin: 12px 0 4px;
        }
        .hap-empty p {
          margin: 0;
          color: #756a67;
          font-size: 13px;
        }
        .hap-total {
          margin: 0;
          font-size: 13px;
          color: #4b403d;
        }
        .hap-payout,
        .hap-waiting {
          border: 1px solid #eadfd5;
          border-radius: 12px;
          padding: 12px;
          background: #fffdf9;
          display: grid;
          gap: 10px;
        }
        .hap-payout {
          border-color: #b7dfc6;
          background: #f4fbf6;
        }
        .hap-payout-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .hap-payout-head > div {
          display: grid;
          gap: 3px;
          min-width: 0;
        }
        .hap-payout-head strong {
          color: #176b35;
          font-size: 14px;
        }
        .hap-payout-head span {
          font-size: 12.5px;
          color: #4b403d;
        }
        .hap-waiting h4,
        .hap-received h4 {
          margin: 0;
          font-size: 14px;
        }
        .hap-lines {
          display: grid;
          gap: 4px;
        }
        .hap-line {
          display: grid;
          grid-template-columns: auto 90px minmax(0, 1fr) auto;
          align-items: center;
          gap: 10px;
          padding: 7px 10px;
          border-radius: 8px;
          background: #fff;
          border: 1px solid #f0e6dc;
          font-size: 13px;
        }
        .hap-payout .hap-line,
        .hap-received .hap-line {
          grid-template-columns: 90px minmax(0, 1fr) auto;
        }
        .hap-received .hap-line {
          grid-template-columns: 90px minmax(0, 1fr) auto auto;
        }
        .hap-line.is-checked {
          border-color: #cfa39f;
          background: #fff4f2;
        }
        label.hap-line {
          cursor: pointer;
        }
        .hap-label {
          font-weight: 700;
          min-width: 0;
          overflow-wrap: anywhere;
        }
        .hap-amount {
          font-weight: 800;
          color: #166534;
          white-space: nowrap;
        }
        .hap-bar {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          justify-content: flex-end;
          font-size: 13px;
        }
        .hap-bar > span {
          margin-right: auto;
        }
        .hap-bar label {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          color: #6b5d57;
        }
        .hap .btn {
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          gap: 6px !important;
          white-space: nowrap;
        }
        .hap-help {
          margin: 0;
          font-size: 12.5px;
          color: #756a67;
        }
        .hap-received {
          display: grid;
          gap: 6px;
        }
        .hap-received-group {
          border: 1px solid #eadfd5;
          border-radius: 10px;
          padding: 8px 10px;
          background: #fff;
        }
        .hap-received-group summary {
          display: flex;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          font-size: 13px;
          font-weight: 700;
        }
        .hap-received-group .hap-line {
          margin-top: 6px;
        }
        .hap-undo {
          padding: 4px 8px !important;
          font-size: 12px !important;
        }
        .hap-spin {
          animation: hap-spin 1s linear infinite;
        }
        @keyframes hap-spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 600px) {
          .hap-line,
          .hap-payout .hap-line,
          .hap-received .hap-line {
            grid-template-columns: auto minmax(0, 1fr) auto;
          }
          .hap-line > span:first-of-type {
            display: none;
          }
          .hap-payout .hap-line,
          .hap-received .hap-line {
            grid-template-columns: minmax(0, 1fr) auto;
          }
          .hap-received .hap-line {
            grid-template-columns: minmax(0, 1fr) auto auto;
          }
        }
      `}</style>
    </div>
  );
}
