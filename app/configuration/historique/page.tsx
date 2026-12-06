'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, History, Search, X } from 'lucide-react';

/*
 * Configuration → Historique des modifications
 * Tout le journal (6 derniers mois), avec filtres.
 */

type Item = { id: number; at: string; email: string | null; position: string | null; area: string; summary: string };
type Actor = { email: string; position: string };

const AREA_COLORS: Record<string, string> = {
  'Trésorerie': '#176b35',
  'Adhérents': '#1e4fa3',
  'Agenda': '#7c3aed',
  'Instances': '#b45309',
  'Scolarité': '#b45309',
  'Classes': '#b45309',
  'Site internet': '#0e7490',
  'Facebook': '#1d4ed8',
  'Docs Drive': '#4d7c0f',
  'Configuration': '#8f211c',
  'Clôture': '#8f211c',
  'Guide': '#756a67',
};

function dayLabel(value: string) {
  const date = new Date(value);
  const key = (d: Date) => d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (key(date) === key(today)) return 'Aujourd’hui';
  if (key(date) === key(yesterday)) return 'Hier';
  const text = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function hour(value: string) {
  return new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
}

export default function HistoriquePage() {
  const [items, setItems] = useState<Item[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [actors, setActors] = useState<Actor[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [area, setArea] = useState('');
  const [actor, setActor] = useState('');
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function load(append: boolean) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (area) params.set('area', area);
      if (actor) params.set('actor', actor);
      if (search) params.set('q', search);
      if (append && items.length) params.set('before', String(items[items.length - 1].id));
      const response = await fetch(`/api/configuration/historique?${params}`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Chargement impossible.');
      setItems((current) => (append ? [...current, ...data.items] : data.items));
      setMore(Boolean(data.more));
      setAreas(data.areas || []);
      setActors(data.actors || []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, actor, search]);

  function onType(value: string) {
    setTyped(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSearch(value.trim()), 400);
  }

  const groups = useMemo(() => {
    const list: { day: string; items: Item[] }[] = [];
    for (const item of items) {
      const day = dayLabel(item.at);
      const last = list[list.length - 1];
      if (last && last.day === day) last.items.push(item);
      else list.push({ day, items: [item] });
    }
    return list;
  }, [items]);

  const filtered = Boolean(area || actor || search);

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Configuration · Historique</div>
          <h1>Historique des modifications</h1>
          <div className="kicker">
            Tout ce qui a été modifié par les membres du bureau, des plus récentes aux plus anciennes. Le journal garde les 6
            derniers mois.
          </div>
        </div>
        <div className="topbar-right">
          <Link className="btn" href="/configuration">
            <ArrowLeft size={14} />
            Configuration
          </Link>
        </div>
      </div>

      <section className="card section-card">
        <div className="hi-filters">
          <div className="hi-field">
            <label className="hi-label">Personne</label>
            <select className="input" value={actor} onChange={(e) => setActor(e.target.value)}>
              <option value="">Tout le monde</option>
              {actors.map((a) => (
                <option key={a.email} value={a.email}>
                  {a.position}
                </option>
              ))}
            </select>
          </div>
          <div className="hi-field">
            <label className="hi-label">Rubrique</label>
            <select className="input" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Toutes</option>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="hi-field hi-grow">
            <label className="hi-label">Rechercher</label>
            <div className="hi-search">
              <Search size={15} />
              <input className="input" value={typed} placeholder="Ex. : DUPONT, cotisation, 6A…" onChange={(e) => onType(e.target.value)} />
            </div>
          </div>
          {filtered && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setArea('');
                setActor('');
                setTyped('');
                setSearch('');
              }}
            >
              <X size={14} />
              Effacer les filtres
            </button>
          )}
        </div>

        {error && (
          <div className="notice notice-error" style={{ marginTop: 14 }}>
            <AlertTriangle size={17} />
            <div>{error}</div>
          </div>
        )}

        {!error && !loading && items.length === 0 && (
          <p className="hi-muted" style={{ marginTop: 18 }}>
            {filtered ? 'Aucune modification ne correspond à ces filtres.' : 'Aucune modification enregistrée pour le moment.'}
          </p>
        )}

        <div className="hi-list">
          {groups.map((group) => (
            <div key={group.day} className="hi-day">
              <h3>{group.day}</h3>
              {group.items.map((item) => (
                <div key={item.id} className="hi-row">
                  <span className="hi-time">{hour(item.at)}</span>
                  <span className="hi-area" style={{ color: AREA_COLORS[item.area] || '#756a67', borderColor: AREA_COLORS[item.area] || '#d9c9bb' }}>
                    {item.area}
                  </span>
                  <span className="hi-text">
                    <strong title={item.email || undefined}>{item.position || item.email || 'Quelqu’un'}</strong> {item.summary}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {loading && <p className="hi-muted">Chargement…</p>}

        {more && !loading && (
          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <button type="button" className="btn" onClick={() => load(true)}>
              <History size={14} />
              Voir les plus anciennes
            </button>
          </div>
        )}
      </section>

      <style jsx global>{`
        .hi-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: flex-end;
        }
        .hi-field {
          display: grid;
          gap: 4px;
          min-width: 180px;
        }
        .hi-grow {
          flex: 1 1 240px;
        }
        .hi-label {
          font-size: 12px;
          font-weight: 700;
          color: var(--gipe-muted);
        }
        .hi-search {
          position: relative;
        }
        .hi-search svg {
          position: absolute;
          left: 11px;
          top: 50%;
          transform: translateY(-50%);
          color: var(--gipe-muted);
        }
        .hi-search .input {
          padding-left: 34px;
          width: 100%;
          box-sizing: border-box;
        }
        .hi-muted {
          color: var(--gipe-muted);
        }
        .hi-list {
          margin-top: 18px;
        }
        .hi-day h3 {
          margin: 18px 0 8px;
          font-size: 14px;
          color: var(--gipe-muted);
          text-transform: none;
        }
        .hi-day:first-child h3 {
          margin-top: 0;
        }
        .hi-row {
          display: grid;
          grid-template-columns: 48px 118px 1fr;
          gap: 10px;
          align-items: baseline;
          padding: 9px 4px;
          border-bottom: 1px solid #f1e8e0;
          font-size: 14px;
          line-height: 1.45;
        }
        .hi-time {
          color: var(--gipe-muted);
          font-size: 13px;
          font-variant-numeric: tabular-nums;
        }
        .hi-area {
          justify-self: start;
          font-size: 11px;
          font-weight: 700;
          border: 1px solid;
          border-radius: 999px;
          padding: 1px 8px;
          white-space: nowrap;
        }
        .hi-text {
          min-width: 0;
          overflow-wrap: anywhere;
        }
        @media (max-width: 640px) {
          .hi-row {
            grid-template-columns: 44px 1fr;
          }
          .hi-text {
            grid-column: 1 / -1;
          }
          .hi-field {
            min-width: 0;
            flex: 1 1 100%;
          }
        }
      `}</style>
    </>
  );
}
