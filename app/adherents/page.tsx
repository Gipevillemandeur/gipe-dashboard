'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import AdherentEmails from '@/components/AdherentEmails';
import GmailContacts from '@/components/GmailContacts';
import ReadOnlyBadge from '@/components/ReadOnlyBadge';
import { useCanEdit } from '@/lib/use-access';
import {
  Users,
  Plus,
  Search,
  CreditCard,
  GraduationCap,
  History,
  UserCheck,
  Landmark,
  Mail,
  Contact,
  AlertTriangle,
  X,
} from 'lucide-react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Famille d'une année précédente (renouvellement) */
type PreviousFamily = {
  adherentId: string;
  lastName: string;
  firstName: string;
  address: string;
  phone: string;
  email: string;
  lastYear: string;
  alreadyMember: boolean;
  children: {
    id: string;
    lastName: string;
    firstName: string;
    previousClass: string;
  }[];
};

type Child = {
  id?: string;
  lastName: string;
  firstName: string;
  classId?: string;
  className: string;
};

type Member = {
  id: string;
  lastName: string;
  firstName: string;
  address: string;
  phone: string;
  email: string;
  renewal: boolean;
  councilParticipation: 'no' | 'child_class' | 'all_classes';
  boardMember: boolean;
  caMember: boolean;
  paymentReceived: boolean;
  paymentDate: string | null;
  paymentMethod: string | null;
  chequeNumber: string | null;
  amount: number | null;
  children: Child[];
};

type ClassItem = {
  id: string;
  name: string;
};

type FormChild = {
  id?: string;
  lastName: string;
  firstName: string;
  classId: string;
  // classe de l'année précédente (renouvellement)
  previousClass?: string;
};

type AdherentForm = {
  // famille reprise d'une année précédente
  adherentId?: string;
  lastName: string;
  firstName: string;
  address: string;
  phone: string;
  email: string;
  renewal: boolean;
  councilParticipation: 'no' | 'child_class' | 'all_classes';
  boardMember: boolean;
  caMember: boolean;
  paymentReceived: boolean;
  paymentDate: string;
  paymentMethod: string;
  chequeNumber: string;
  amount: string;
  children: FormChild[];
};

const emptyForm: AdherentForm = {
  lastName: '',
  firstName: '',
  address: '',
  phone: '',
  email: '',
  renewal: false,
  councilParticipation: 'no',
  boardMember: false,
  caMember: false,
  paymentReceived: false,
  paymentDate: '',
  paymentMethod: '',
  chequeNumber: '',
  amount: '',
  children: [],
};

/*
 * Coordonnées manquantes (triangle « attention » dans la liste).
 */
function missingContact(member: { email: string; phone: string }) {
  const noEmail = !String(member.email || '').trim();
  const noPhone = !String(member.phone || '').trim();
  if (noEmail && noPhone) return 'Pas d’e-mail ni de téléphone';
  if (noEmail) return 'Pas d’e-mail';
  if (noPhone) return 'Pas de téléphone';
  return null;
}

export default function AdherentsPage() {
  const { canEdit, readOnly } = useCanEdit('members');
  const [members, setMembers] = useState<Member[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [schoolYear, setSchoolYear] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showEmails, setShowEmails] = useState(false);
  const [showGmail, setShowGmail] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<AdherentForm>(emptyForm);

  // Erreurs affichées DANS la fenêtre (et non derrière).
  const [formError, setFormError] = useState('');

  // Enfant déjà inscrit par une autre adhésion : confirmation.
  const [sharedChildWarning, setSharedChildWarning] =
    useState('');

  // Renouvellement : familles des années précédentes.
  const [families, setFamilies] = useState<PreviousFamily[]>([]);
  const [searchingFamilies, setSearchingFamilies] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function load() {
    setLoading(true);
    setError('');

    try {
      const membersResponse = await fetch('/api/adherents', {
        cache: 'no-store',
      });

      const membersData = await membersResponse.json();

      if (!membersResponse.ok) {
        throw new Error(
          membersData.error || 'Impossible de charger les adhérents.'
        );
      }

      setMembers(membersData.members || []);
      setSchoolYear(membersData.schoolYear || null);

      // Les classes viennent de l'API Adhérents : pas besoin
      // de l'autorisation « Configuration ».
      setClasses(
        (membersData.classes || []).map((item: any) => ({
          id: item.id,
          name: item.name,
        }))
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Impossible de charger les données.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filteredMembers = useMemo(() => {
    const value = search.trim().toLowerCase();

    if (!value) return members;

    return members.filter((member) => {
      const childrenText = member.children
        .map(
          (child) =>
            `${child.firstName} ${child.lastName} ${child.className}`
        )
        .join(' ');

      return (
        `${member.firstName} ${member.lastName}`
          .toLowerCase()
          .includes(value) ||
        member.email.toLowerCase().includes(value) ||
        member.phone.toLowerCase().includes(value) ||
        childrenText.toLowerCase().includes(value)
      );
    });
  }, [members, search]);

  /*
   * Répartition : un ADHÉRENT compte une fois dans chaque
   * classe où il a au moins un enfant (comme le bilan).
   */
  const byClass = useMemo(() => {
    const sets: Record<string, Set<string>> = {};

    for (const member of members) {
      for (const child of member.children) {
        if (!child.className) continue;

        sets[child.className] =
          sets[child.className] || new Set<string>();
        sets[child.className].add(member.id);
      }
    }

    return Object.entries(sets)
      .map(([name, ids]) => ({ name, count: ids.size }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, 'fr', {
          numeric: true,
        })
      );
  }, [members]);

  /*
   * Parents volontaires pour les conseils de classe,
   * classe par classe.
   * - « Classe enfant » : volontaire pour la/les classe(s)
   *   de ses enfants ;
   * - « Toute classe » : volontaire partout (renfort).
   */
  const delegates = useMemo(() => {
    const allClasses = members
      .filter((m) => m.councilParticipation === 'all_classes')
      .sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(
          `${b.lastName} ${b.firstName}`,
          'fr'
        )
      );

    const rows = classes.map((cls) => {
      const parents = members
        .filter(
          (m) =>
            m.councilParticipation !== 'no' &&
            m.children.some(
              (child) =>
                child.classId === cls.id ||
                (!child.classId && child.className === cls.name)
            )
        )
        .sort((a, b) =>
          `${a.lastName} ${a.firstName}`.localeCompare(
            `${b.lastName} ${b.firstName}`,
            'fr'
          )
        );

      const reinforcements = allClasses.filter(
        (m) => !parents.some((p) => p.id === m.id)
      );

      return { cls, parents, reinforcements };
    });

    return {
      rows,
      allClasses,
      covered: rows.filter((row) => row.parents.length > 0).length,
    };
  }, [members, classes]);

  /*
   * Conseil d'administration : membres du CA
   * (les membres du bureau en font forcément partie).
   */
  const caMembers = useMemo(
    () =>
      members
        .filter((m) => m.caMember || m.boardMember)
        .sort(
          (a, b) =>
            Number(b.boardMember) - Number(a.boardMember) ||
            `${a.lastName} ${a.firstName}`.localeCompare(
              `${b.lastName} ${b.firstName}`,
              'fr'
            )
        ),
    [members]
  );

  function addChild() {
    setForm((current) => ({
      ...current,
      children: [
        ...current.children,
        {
          lastName: '',
          firstName: '',
          classId: '',
        },
      ],
    }));
  }

  function removeChild(index: number) {
    setForm((current) => ({
      ...current,
      children: current.children.filter(
        (_, i) => i !== index
      ),
    }));
  }

  function updateChild(
    index: number,
    field: keyof FormChild,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      children: current.children.map((child, i) =>
        i === index
          ? {
              ...child,
              [field]: value,
            }
          : child
      ),
    }));
  }

  function resetFormMessages() {
    setFormError('');
    setSharedChildWarning('');
    setFamilies([]);
  }

  function openNewMember() {
    setEditingMember(null);
    setForm(emptyForm);
    resetFormMessages();
    setShowForm(true);
  }

  /*
   * Renouvellement : recherche des familles des années
   * précédentes pendant la saisie du nom / prénom.
   */
  function searchFamilies(lastName: string, firstName: string) {
    if (searchTimer.current) clearTimeout(searchTimer.current);

    const query = `${lastName} ${firstName}`.trim();

    if (query.length < 2) {
      setFamilies([]);
      return;
    }

    searchTimer.current = setTimeout(async () => {
      setSearchingFamilies(true);

      try {
        const response = await fetch(
          `/api/adherents?previous=${encodeURIComponent(query)}`,
          { cache: 'no-store' }
        );
        const data = await response.json();
        setFamilies(response.ok ? data.families || [] : []);
      } catch {
        setFamilies([]);
      } finally {
        setSearchingFamilies(false);
      }
    }, 350);
  }

  function updateName(field: 'lastName' | 'firstName', value: string) {
    const next = { ...form, [field]: value, adherentId: undefined };
    setForm(next);

    if (!editingMember && next.renewal) {
      searchFamilies(next.lastName, next.firstName);
    }
  }

  function pickFamily(family: PreviousFamily) {
    setForm((current) => ({
      ...current,
      adherentId: family.adherentId,
      renewal: true,
      lastName: family.lastName,
      firstName: family.firstName,
      address: family.address,
      phone: family.phone,
      email: family.email,
      children: family.children.map((child) => ({
        id: child.id,
        lastName: child.lastName,
        firstName: child.firstName,
        classId: '',
        previousClass: child.previousClass,
      })),
    }));
    setFamilies([]);
    setFormError('');
  }

  function openEditMember(member: Member) {
    setEditingMember(member);

    setForm({
      lastName: member.lastName,
      firstName: member.firstName,
      address: member.address || '',
      phone: member.phone || '',
      email: member.email || '',
      renewal: member.renewal,
      councilParticipation:
        member.councilParticipation,
      boardMember: member.boardMember,
      caMember: member.caMember,
      paymentReceived: member.paymentReceived,
      paymentDate: member.paymentDate || '',
      paymentMethod: member.paymentMethod || '',
      chequeNumber: member.chequeNumber || '',
      amount:
        member.amount !== null &&
        member.amount !== undefined
          ? String(member.amount)
          : '',
      children: member.children.map((child) => ({
        id: child.id,
        lastName: child.lastName,
        firstName: child.firstName,
        classId: child.classId || '',
      })),
    });

    resetFormMessages();
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingMember(null);
    setForm(emptyForm);
    resetFormMessages();
  }

  async function saveMember(allowSharedChildren = false) {
    setFormError('');
    setSharedChildWarning('');

    if (!form.lastName.trim() || !form.firstName.trim()) {
      setFormError('Le nom et le prénom sont obligatoires.');
      return;
    }

    if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())) {
      setFormError(
        'L’adresse e-mail semble mal écrite (exemple : prenom.nom@gmail.com).'
      );
      return;
    }

    if (
      form.children.some(
        (child) =>
          (child.lastName.trim() || child.firstName.trim()) &&
          !child.classId
      )
    ) {
      setFormError('Choisis la classe de chaque enfant.');
      return;
    }

    setSaving(true);

    try {
      const isEditing = Boolean(editingMember);

      const payload = {
        ...form,
        allowSharedChildren,
        ...(isEditing
          ? {
              id: editingMember?.id,
            }
          : {}),
      };

      const response = await fetch(
        '/api/adherents',
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json();

      if (response.status === 409 && data.sharedChild) {
        // Demande de confirmation dans la fenêtre.
        setSharedChildWarning(data.error);
        return;
      }

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Impossible d’enregistrer l’adhérent.'
        );
      }

      setShowForm(false);
      setEditingMember(null);
      setForm(emptyForm);
      resetFormMessages();

      await load();
    } catch (e) {
      setFormError(
        e instanceof Error
          ? e.message
          : 'Impossible d’enregistrer l’adhérent.'
      );
    } finally {
      setSaving(false);
    }
  }

  function paymentLabel(method: string | null) {
    switch (method) {
      case 'cheque':
        return 'Chèque';
      case 'cash':
        return 'Espèces';
      case 'transfer':
        return 'Virement';
      case 'online':
        return 'Paiement en ligne';
      case 'other':
        return 'Autre';
      default:
        return '—';
    }
  }

  function councilLabel(
    value: Member['councilParticipation']
  ) {
    switch (value) {
      case 'child_class':
        return 'Classe enfant';
      case 'all_classes':
        return 'Toute classe';
      default:
        return 'Non';
    }
  }

  return (
    <>
      <div className="topbar adherents-topbar">
        <div>
          <div className="eyebrow">Adhérents</div>

          <h1>Gestion des adhérents</h1>

          <div className="kicker">
            Année scolaire {schoolYear || '—'}
          </div>
        </div>

        <div className="topbar-right adherents-topbar-action">
          {canEdit ? (
            <>
              <button
                className="btn"
                onClick={() => setShowEmails(true)}
                disabled={loading}
              >
                <Mail size={14} />
                E-mails
              </button>

              <button
                className="btn"
                onClick={() => setShowGmail(true)}
                title="Contacts Gmail : groupe « Adhérents GIPE » et groupes par classe"
              >
                <Contact size={14} />
                Contacts Gmail
              </button>

              <button
                className="btn btn-primary"
                onClick={openNewMember}
              >
                <Plus size={14} />
                Ajouter un adhérent
              </button>
            </>
          ) : (
            readOnly && <ReadOnlyBadge />
          )}
        </div>
      </div>

      {error && (
        <div className="notice notice-error adherents-error">
          {error}
        </div>
      )}

      <section className="card adherents-summary">
        <div className="adherents-summary-grid">
          <div className="adherents-stat">
            <div className="stat-label">
              ADHÉRENTS
            </div>

            <div className="stat-value">
              {members.length}
            </div>

            <div className="stat-note">
              adhérent
              {members.length > 1 ? 's' : ''} cette
              année
            </div>
          </div>

          <div>
            <div className="adherents-class-title">
              <GraduationCap size={17} />
              <strong>
                Répartition par classe
              </strong>
            </div>

            {byClass.length === 0 ? (
              <div className="kicker">
                Aucun enfant rattaché à une classe
                pour le moment.
              </div>
            ) : (
              <div className="adherents-class-list">
                {byClass.map((item) => (
                  <span
                    key={item.name}
                    className="badge badge-info adherents-class-badge"
                  >
                    {item.name} · {item.count}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="card section-card">
        <div className="section-head adherents-list-head">
          <div>
            <h2 className="section-title">
              Liste des adhérents
            </h2>

            <p className="section-sub">
              {filteredMembers.length} adhérent
              {filteredMembers.length > 1
                ? 's'
                : ''}{' '}
              affiché
              {filteredMembers.length > 1
                ? 's'
                : ''}
            </p>
          </div>

          <div className="adherents-search">
            <Search
              className="adherents-search-icon"
              size={15}
            />

            <input
              className="input"
              placeholder="Rechercher un nom, enfant, classe..."
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
            />
          </div>
        </div>

        {loading ? (
          <p className="kicker">
            Chargement des adhérents…
          </p>
        ) : filteredMembers.length === 0 ? (
          <div className="adherents-empty">
            <Users
              size={32}
              style={{ opacity: 0.35 }}
            />

            <h3>Aucun adhérent</h3>

            <p className="section-sub">
              Commence par ajouter le premier
              adhérent de l'année.
            </p>
          </div>
        ) : (
          <>
            <div className="adherents-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Adhérent</th>
                    <th>Enfant(s)</th>
                    <th>Conseils</th>
                    <th>Renouvellement</th>
                    <th>Paiement</th>
                    <th>Bureau</th>
                    <th>CA</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredMembers.map(
                    (member) => (
                      <tr key={member.id}>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              openEditMember(
                                member
                              )
                            }
                            className="adherent-name-button"
                          >
                            {member.lastName}{' '}
                            {member.firstName}
                          </button>

                          {missingContact(member) && (
                            <span
                              className="adherent-missing"
                              title={`${missingContact(member)} enregistré`}
                              aria-label={missingContact(member) || ''}
                            >
                              <AlertTriangle size={13} />
                            </span>
                          )}

                          <div className="adherent-contact">
                            {member.phone ||
                              member.email ||
                              '—'}
                          </div>
                        </td>

                        <td>
                          {member.children.length ===
                          0 ? (
                            '—'
                          ) : (
                            <div className="adherent-children-list">
                              {member.children.map(
                                (
                                  child,
                                  index
                                ) => (
                                  <span
                                    key={
                                      child.id ||
                                      index
                                    }
                                  >
                                    {
                                      child.lastName
                                    }{' '}
                                    {
                                      child.firstName
                                    }

                                    {child.className
                                      ? ` · ${child.className}`
                                      : ''}
                                  </span>
                                )
                              )}
                            </div>
                          )}
                        </td>

                        <td>
                          <span className="badge badge-info">
                            {councilLabel(
                              member.councilParticipation
                            )}
                          </span>
                        </td>

                        <td>
                          {member.renewal ? (
                            <span className="badge badge-ok">
                              Oui
                            </span>
                          ) : (
                            <span className="badge badge-warn">
                              Non
                            </span>
                          )}
                        </td>

                        <td>
                          {member.paymentReceived ? (
                            <span className="badge badge-ok">
                              <CreditCard size={11} />

                              {paymentLabel(
                                member.paymentMethod
                              )}
                            </span>
                          ) : (
                            <span className="badge badge-warn">
                              À payer
                            </span>
                          )}
                        </td>

                        <td>
                          {member.boardMember
                            ? '✓'
                            : '—'}
                        </td>

                        <td>
                          {member.caMember
                            ? '✓'
                            : '—'}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>

            <div className="adherents-mobile-list">
              {filteredMembers.map(
                (member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="adherent-mobile-card"
                    onClick={() =>
                      openEditMember(member)
                    }
                  >
                    <div className="adherent-mobile-card-head">
                      <div>
                        <strong>
                          {member.lastName}{' '}
                          {member.firstName}
                          {missingContact(member) && (
                            <span
                              className="adherent-missing"
                              aria-label={missingContact(member) || ''}
                            >
                              <AlertTriangle size={13} />
                            </span>
                          )}
                        </strong>

                        <span>
                          {member.phone ||
                            member.email ||
                            'Aucun contact'}
                        </span>

                        {missingContact(member) && (
                          <span className="adherent-missing-text">
                            {missingContact(member)}
                          </span>
                        )}
                      </div>

                      <span className="adherent-mobile-edit">
                        Modifier
                      </span>
                    </div>

                    <div className="adherent-mobile-children">
                      <span className="adherent-mobile-label">
                        Enfant(s)
                      </span>

                      {member.children.length ===
                      0 ? (
                        <span>—</span>
                      ) : (
                        member.children.map(
                          (child, index) => (
                            <span
                              key={
                                child.id ||
                                index
                              }
                            >
                              {child.lastName}{' '}
                              {child.firstName}

                              {child.className
                                ? ` · ${child.className}`
                                : ''}
                            </span>
                          )
                        )
                      )}
                    </div>

                    <div className="adherent-mobile-badges">
                      <span className="badge badge-info">
                        Conseils :{' '}
                        {councilLabel(
                          member.councilParticipation
                        )}
                      </span>

                      <span
                        className={
                          member.renewal
                            ? 'badge badge-ok'
                            : 'badge badge-warn'
                        }
                      >
                        Renouvellement :{' '}
                        {member.renewal
                          ? 'Oui'
                          : 'Non'}
                      </span>

                      <span
                        className={
                          member.paymentReceived
                            ? 'badge badge-ok'
                            : 'badge badge-warn'
                        }
                      >
                        Paiement :{' '}
                        {member.paymentReceived
                          ? paymentLabel(
                              member.paymentMethod
                            )
                          : 'À payer'}
                      </span>

                      {member.boardMember && (
                        <span className="badge badge-info">
                          Bureau
                        </span>
                      )}

                      {member.caMember && (
                        <span className="badge badge-info">
                          CA
                        </span>
                      )}
                    </div>
                  </button>
                )
              )}
            </div>
          </>
        )}
      </section>

      {!loading && (
        <section className="card section-card adherents-extra">
          <div className="section-head">
            <div>
              <h2 className="section-title adherents-extra-title">
                <UserCheck size={18} />
                Parents volontaires pour les conseils de classe
              </h2>
              <p className="section-sub">
                {classes.length === 0
                  ? 'Aucune classe pour l’année en cours : importe d’abord le listing du collège.'
                  : `${delegates.covered} classe${delegates.covered > 1 ? 's' : ''} sur ${classes.length} avec au moins un parent de la classe volontaire.`}
              </p>
            </div>
          </div>

          {delegates.allClasses.length > 0 && (
            <div className="adherents-all-classes">
              <strong>Volontaires pour toutes les classes :</strong>{' '}
              {delegates.allClasses
                .map((m) => `${m.lastName} ${m.firstName}`)
                .join(', ')}
            </div>
          )}

          {classes.length > 0 && (
            <div className="adherents-delegates">
              {delegates.rows.map(({ cls, parents, reinforcements }) => {
                const status =
                  parents.length > 0
                    ? 'ok'
                    : reinforcements.length > 0
                      ? 'warn'
                      : 'empty';

                return (
                  <div
                    key={cls.id}
                    className={`adherents-delegate-row delegate-${status}`}
                  >
                    <div className="adherents-delegate-class">
                      {cls.name}
                    </div>

                    <div className="adherents-delegate-people">
                      {parents.length > 0 ? (
                        parents.map((m) => (
                          <span key={m.id} className="adherents-delegate-chip">
                            {m.lastName} {m.firstName}
                            {m.councilParticipation === 'all_classes' && (
                              <em> · toutes classes</em>
                            )}
                          </span>
                        ))
                      ) : status === 'warn' ? (
                        <span className="adherents-delegate-note">
                          Aucun parent de la classe — renfort possible :{' '}
                          {reinforcements.length <= 3
                            ? reinforcements
                                .map((m) => `${m.lastName} ${m.firstName}`)
                                .join(', ')
                            : `${reinforcements.length} volontaires toutes classes`}
                        </span>
                      ) : (
                        <span className="adherents-delegate-note">
                          Aucun volontaire
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {!loading && (
        <section className="card section-card adherents-extra">
          <div className="section-head">
            <div>
              <h2 className="section-title adherents-extra-title">
                <Landmark size={18} />
                Conseil d’administration
              </h2>
              <p className="section-sub">
                {caMembers.length} membre{caMembers.length > 1 ? 's' : ''} du CA,
                dont {caMembers.filter((m) => m.boardMember).length} membre
                {caMembers.filter((m) => m.boardMember).length > 1 ? 's' : ''} du
                bureau (surlignés).
              </p>
            </div>
          </div>

          {caMembers.length === 0 ? (
            <p className="kicker">
              Aucun membre du CA pour le moment : coche la case « CA »
              dans la fiche de l’adhérent.
            </p>
          ) : (
            <div className="adherents-ca-list">
              {caMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`adherents-ca-row ${m.boardMember ? 'is-board' : ''}`}
                  onClick={() => openEditMember(m)}
                >
                  <div className="adherents-ca-name">
                    <strong>
                      {m.lastName} {m.firstName}
                    </strong>
                    {m.boardMember && (
                      <span className="adherents-ca-badge">Bureau</span>
                    )}
                  </div>

                  <div className="adherents-ca-children">
                    {m.children.length === 0
                      ? '—'
                      : m.children
                          .map((c) =>
                            c.className
                              ? `${c.firstName} (${c.className})`
                              : c.firstName
                          )
                          .join(', ')}
                  </div>

                  <div className="adherents-ca-contact">
                    {m.phone && <span>{m.phone}</span>}
                    {m.email && <span>{m.email}</span>}
                    {!m.phone && !m.email && <span>—</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {showGmail && canEdit && <GmailContacts onClose={() => setShowGmail(false)} />}

      {showEmails && canEdit && (
        <AdherentEmails
          members={members}
          classes={classes}
          schoolYear={schoolYear}
          onClose={() => setShowEmails(false)}
        />
      )}

      {showForm && (
        <div className="adherents-modal-backdrop">
          <div className="card adherents-modal">
            <div className="section-head adherents-modal-head">
              <div>
                <div className="eyebrow">
                  {editingMember
                    ? 'Fiche adhérent'
                    : 'Nouvelle adhésion'}
                </div>

                <h2 className="section-title">
                  {editingMember
                    ? `${editingMember.lastName} ${editingMember.firstName}`
                    : 'Ajouter un adhérent'}
                </h2>
              </div>

              <button
                className="btn"
                onClick={closeForm}
                disabled={saving}
                type="button"
              >
                <X size={15} />
              </button>
            </div>

            <div className="adherents-form">
              {/* Lecture seule : la fiche est affichée, champs grisés. */}
              <fieldset
                className="adherents-readonly-fieldset"
                disabled={!canEdit}
                style={{ display: 'contents', border: 0, margin: 0, padding: 0 }}
              >
              <label className="adherents-renewal">
                <input
                  type="checkbox"
                  checked={form.renewal}
                  onChange={(e) => {
                    const renewal = e.target.checked;
                    setForm({ ...form, renewal, adherentId: renewal ? form.adherentId : undefined });

                    if (renewal && !editingMember) {
                      searchFamilies(form.lastName, form.firstName);
                    } else {
                      setFamilies([]);
                    }
                  }}
                />
                <span>
                  <strong>Renouvellement</strong>
                  {!editingMember && (
                    <small>
                      Famille déjà adhérente une année précédente : tape
                      le nom, puis choisis-la pour reprendre ses
                      informations et ses enfants.
                    </small>
                  )}
                </span>
              </label>

              <div>
                <h3 className="section-title">
                  Informations adhérent
                </h3>

                <div className="adherents-fields-grid">
                  <input
                    className="input"
                    placeholder="Nom *"
                    value={form.lastName}
                    onChange={(e) =>
                      updateName('lastName', e.target.value)
                    }
                  />

                  <input
                    className="input"
                    placeholder="Prénom *"
                    value={form.firstName}
                    onChange={(e) =>
                      updateName('firstName', e.target.value)
                    }
                  />

                  <input
                    className="input"
                    placeholder="Adresse"
                    value={form.address}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        address:
                          e.target.value,
                      })
                    }
                  />

                  <input
                    className="input"
                    placeholder="Téléphone"
                    value={form.phone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        phone:
                          e.target.value,
                      })
                    }
                  />

                  <input
                    className="input"
                    placeholder="Mail"
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        email:
                          e.target.value,
                      })
                    }
                  />
                </div>

                {!editingMember && form.renewal && (
                  <div className="adherents-families">
                    {form.adherentId ? (
                      <div className="adherents-family-picked">
                        <History size={15} />
                        Famille reprise de l’an dernier : vérifie les
                        coordonnées et choisis la nouvelle classe de
                        chaque enfant.
                      </div>
                    ) : searchingFamilies ? (
                      <div className="adherents-family-hint">
                        Recherche…
                      </div>
                    ) : families.length > 0 ? (
                      families.map((family) => (
                        <button
                          key={family.adherentId}
                          type="button"
                          className="adherents-family"
                          onClick={() => pickFamily(family)}
                          disabled={family.alreadyMember}
                        >
                          <strong>
                            {family.lastName.toUpperCase()}{' '}
                            {family.firstName}
                          </strong>
                          <span>
                            {family.alreadyMember
                              ? 'Déjà adhérent(e) cette année'
                              : `Adhérent(e) en ${family.lastYear}`}
                            {family.children.length > 0 &&
                              ` · ${family.children
                                .map(
                                  (c) =>
                                    `${c.firstName}${c.previousClass ? ` (${c.previousClass})` : ''}`
                                )
                                .join(', ')}`}
                          </span>
                          {!family.alreadyMember && (
                            <em>Reprendre</em>
                          )}
                        </button>
                      ))
                    ) : (form.lastName + form.firstName).trim().length >= 2 ? (
                      <div className="adherents-family-hint">
                        Aucune famille trouvée dans les années
                        précédentes.
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <div>
                <div className="section-head adherents-subsection-head">
                  <div>
                    <h3 className="section-title">
                      Enfant(s)
                    </h3>

                    <p className="section-sub">
                      Une même famille peut avoir
                      plusieurs enfants.
                    </p>
                  </div>

                  <button
                    className="btn"
                    onClick={addChild}
                    type="button"
                  >
                    <Plus size={14} />
                    Ajouter un enfant
                  </button>
                </div>

                {form.children.length === 0 && (
                  <p className="kicker">
                    Aucun enfant renseigné.
                  </p>
                )}

                <div className="adherents-children-form">
                  {form.children.map(
                    (child, index) => (
                      <div
                        key={
                          child.id ||
                          `new-${index}`
                        }
                        className="adherents-child-row"
                      >
                        <input
                          className="input"
                          placeholder="Nom"
                          value={
                            child.lastName
                          }
                          onChange={(e) =>
                            updateChild(
                              index,
                              'lastName',
                              e.target.value
                            )
                          }
                        />

                        <input
                          className="input"
                          placeholder="Prénom"
                          value={
                            child.firstName
                          }
                          onChange={(e) =>
                            updateChild(
                              index,
                              'firstName',
                              e.target.value
                            )
                          }
                        />

                        <select
                          className="select"
                          value={
                            child.classId
                          }
                          onChange={(e) =>
                            updateChild(
                              index,
                              'classId',
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            Classe
                          </option>

                          {classes.map(
                            (item) => (
                              <option
                                key={
                                  item.id
                                }
                                value={
                                  item.id
                                }
                              >
                                {item.name}
                              </option>
                            )
                          )}
                        </select>

                        <button
                          className="btn"
                          type="button"
                          title="Supprimer"
                          onClick={() =>
                            removeChild(
                              index
                            )
                          }
                        >
                          <X size={14} />
                        </button>

                        {child.previousClass && (
                          <div className="adherents-child-hint">
                            L’an dernier : {child.previousClass}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>

              <div>
                <h3 className="section-title">
                  Participation à la vie du GIPE
                </h3>

                <div className="adherents-participation">
                  <label className="adherents-label">
                    Souhaite participer aux conseils
                    de classe ?
                  </label>

                  <div className="adherents-radio-group">
                    <label>
                      <input
                        type="radio"
                        name="council"
                        checked={
                          form.councilParticipation ===
                          'no'
                        }
                        onChange={() =>
                          setForm({
                            ...form,
                            councilParticipation:
                              'no',
                          })
                        }
                      />{' '}
                      Non
                    </label>

                    <label>
                      <input
                        type="radio"
                        name="council"
                        checked={
                          form.councilParticipation ===
                          'child_class'
                        }
                        onChange={() =>
                          setForm({
                            ...form,
                            councilParticipation:
                              'child_class',
                          })
                        }
                      />{' '}
                      Classe de mon enfant
                    </label>

                    <label>
                      <input
                        type="radio"
                        name="council"
                        checked={
                          form.councilParticipation ===
                          'all_classes'
                        }
                        onChange={() =>
                          setForm({
                            ...form,
                            councilParticipation:
                              'all_classes',
                          })
                        }
                      />{' '}
                      Toute classe
                    </label>
                  </div>

                  <div className="adherents-checkbox-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={
                          form.boardMember
                        }
                        onChange={(e) =>
                          setForm({
                            ...form,
                            boardMember:
                              e.target.checked,
                          })
                        }
                      />{' '}
                      Membre du bureau
                    </label>

                    <label>
                      <input
                        type="checkbox"
                        checked={
                          form.caMember
                        }
                        onChange={(e) =>
                          setForm({
                            ...form,
                            caMember:
                              e.target.checked,
                          })
                        }
                      />{' '}
                      Membre du CA
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="section-title">
                  Cotisation / paiement
                </h3>

                <div className="adherents-payment-grid">
                  <label className="adherents-field-label">
                    <span>Paiement</span>

                    <select
                      className="select"
                      value={
                        form.paymentReceived
                          ? 'yes'
                          : 'no'
                      }
                      onChange={(e) =>
                        setForm({
                          ...form,
                          paymentReceived:
                            e.target.value ===
                            'yes',
                        })
                      }
                    >
                      <option value="no">
                        Non payé
                      </option>

                      <option value="yes">
                        Payé
                      </option>
                    </select>
                  </label>

                  <label className="adherents-field-label">
                    <span>Date</span>

                    <input
  className={`input adherents-date-input ${
    !form.paymentDate
      ? 'adherents-date-input-empty'
      : ''
  }`}
  type="date"
  value={form.paymentDate}
  onChange={(e) =>
    setForm({
      ...form,
      paymentDate: e.target.value,
    })
  }
/>
                  </label>

                  <label className="adherents-field-label">
                    <span>
                      Mode de paiement
                    </span>

                    <select
                      className="select"
                      value={
                        form.paymentMethod
                      }
                      onChange={(e) =>
                        setForm({
                          ...form,
                          paymentMethod:
                            e.target.value,
                          chequeNumber:
                            e.target.value ===
                            'cheque'
                              ? form.chequeNumber
                              : '',
                        })
                      }
                    >
                      <option value="">
                        Choisir
                      </option>

                      <option value="cheque">
                        Chèque
                      </option>

                      <option value="cash">
                        Espèces
                      </option>

                      <option value="transfer">
                        Virement
                      </option>

                      <option value="online">
                        Paiement en ligne
                      </option>

                      <option value="other">
                        Autre
                      </option>
                    </select>
                  </label>

                  <label className="adherents-field-label">
                    <span>Montant</span>

                    <input
                      className="input"
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.amount}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          amount:
                            e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                {form.paymentMethod ===
                  'cheque' && (
                  <div className="adherents-cheque-field">
                    <label className="adherents-field-label">
                      <span>
                        Numéro de chèque
                      </span>

                      <input
                        className="input"
                        value={
                          form.chequeNumber
                        }
                        onChange={(e) =>
                          setForm({
                            ...form,
                            chequeNumber:
                              e.target.value,
                          })
                        }
                        placeholder="N° du chèque"
                      />
                    </label>
                  </div>
                )}
              </div>

              {form.paymentReceived && (
                <div className="adherents-treasury-note">
                  <CreditCard size={15} />
                  La cotisation sera ajoutée automatiquement dans la
                  Trésorerie (recette « Adhésions »), et mise à jour si
                  tu modifies le montant ici.
                </div>
              )}

              {formError && (
                <div className="notice notice-error adherents-form-error">
                  {formError}
                </div>
              )}

              {sharedChildWarning && (
                <div className="adherents-shared-warning">
                  <strong>Attention :</strong> {sharedChildWarning}
                  <span>
                    C’est normal si l’autre parent a aussi adhéré.
                    Sinon, c’est peut-être un doublon.
                  </span>
                  <div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setSharedChildWarning('')}
                      disabled={saving}
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void saveMember(true)}
                      disabled={saving}
                    >
                      Enregistrer quand même
                    </button>
                  </div>
                </div>
              )}

              </fieldset>

              <div className="adherents-form-actions">
                <button
                  className="btn"
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  {canEdit ? 'Annuler' : 'Fermer'}
                </button>

                {canEdit && (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => void saveMember()}
                  disabled={saving}
                >
                  {saving
                    ? 'Enregistrement…'
                    : editingMember
                      ? 'Enregistrer les modifications'
                      : 'Enregistrer l’adhérent'}
                </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        /* Fiche en lecture seule : pas de boutons d’ajout / suppression. */
        .adherents-readonly-fieldset:disabled button {
          display: none !important;
        }
      `}</style>

      <style jsx>{`
        .adherents-topbar-action {
          flex-wrap: wrap;
        }

        .adherents-topbar-action .btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }

        .adherents-extra {
          margin-top: 18px;
        }

        .adherents-extra-title {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .adherents-all-classes {
          margin: 4px 0 14px;
          padding: 10px 12px;
          border: 1px solid #eadfd5;
          border-radius: 10px;
          background: #fffaf3;
          color: #5f514b;
          font-size: 13px;
          line-height: 1.5;
        }

        .adherents-delegates {
          display: grid;
          gap: 8px;
        }

        .adherents-delegate-row {
          display: grid;
          grid-template-columns: 90px minmax(0, 1fr);
          align-items: center;
          gap: 12px;
          padding: 9px 12px;
          border: 1px solid #eadfd5;
          border-left-width: 4px;
          border-radius: 10px;
          background: #fff;
        }

        .delegate-ok {
          border-left-color: #2f8a57;
        }

        .delegate-warn {
          border-left-color: #d79a2b;
          background: #fffaf0;
        }

        .delegate-empty {
          border-left-color: #b4302a;
          background: #fff5f3;
        }

        .adherents-delegate-class {
          font-weight: 800;
          color: #241c1b;
        }

        .adherents-delegate-people {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          min-width: 0;
        }

        .adherents-delegate-chip {
          padding: 3px 9px;
          border-radius: 999px;
          background: #f2f8f4;
          border: 1px solid #cfe5d7;
          color: #23492f;
          font-size: 12px;
          font-weight: 700;
        }

        .adherents-delegate-chip em {
          font-style: normal;
          font-weight: 500;
          color: #4f6b57;
        }

        .adherents-delegate-note {
          color: #6b5d58;
          font-size: 13px;
        }

        .delegate-empty .adherents-delegate-note {
          color: #9b2a23;
          font-weight: 700;
        }

        .adherents-ca-list {
          display: grid;
          gap: 8px;
        }

        .adherents-ca-row {
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr);
          align-items: center;
          gap: 12px;
          width: 100%;
          padding: 11px 14px;
          border: 1px solid #eadfd5;
          border-radius: 10px;
          background: #fff;
          color: #3a2f2c;
          font: inherit;
          font-size: 13px;
          text-align: left;
          cursor: pointer;
        }

        .adherents-ca-row:hover {
          border-color: #d9c4b6;
        }

        /* Membres du bureau : même rose que la carte « Connecté en tant que ». */
        .adherents-ca-row.is-board {
          background: #fff1f0;
          border-color: #efcac6;
        }

        .adherents-ca-name {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }

        .adherents-ca-name strong {
          color: #241c1b;
        }

        .adherents-ca-badge {
          padding: 2px 8px;
          border-radius: 999px;
          background: #8f211c;
          color: #fff;
          font-size: 11px;
          font-weight: 800;
        }

        .adherents-ca-children,
        .adherents-ca-contact {
          min-width: 0;
          color: #6b5d58;
          overflow-wrap: anywhere;
        }

        .adherents-ca-contact {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        @media (max-width: 760px) {
          .adherents-delegate-row {
            grid-template-columns: minmax(0, 1fr);
            gap: 6px;
          }

          .adherents-ca-row {
            grid-template-columns: minmax(0, 1fr);
            gap: 6px;
          }
        }

        .adherents-renewal {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          padding: 12px 14px;
          border: 1px solid #eadfd5;
          border-radius: 10px;
          background: #fffaf3;
          cursor: pointer;
        }

        .adherents-renewal input {
          width: 17px;
          height: 17px;
          margin-top: 2px;
          accent-color: #8f211c;
        }

        .adherents-renewal span {
          display: grid;
          gap: 3px;
        }

        .adherents-renewal small {
          color: #756a67;
          font-size: 12px;
          line-height: 1.4;
        }

        .adherents-families {
          display: grid;
          gap: 6px;
          margin-top: 10px;
        }

        .adherents-family {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) auto;
          gap: 10px;
          align-items: center;
          padding: 10px 12px;
          border: 1px solid #eadfd5;
          border-radius: 10px;
          background: #fff;
          text-align: left;
          cursor: pointer;
          font-size: 13px;
        }

        .adherents-family:hover:not(:disabled) {
          border-color: #8f211c;
        }

        .adherents-family:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .adherents-family span {
          color: #756a67;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .adherents-family em {
          font-style: normal;
          font-weight: 700;
          color: #8f211c;
        }

        .adherents-family-hint,
        .adherents-family-picked {
          font-size: 12px;
          color: #756a67;
        }

        .adherents-family-picked {
          display: flex;
          gap: 8px;
          align-items: center;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f2fbf4;
          color: #27643a;
          font-weight: 600;
        }

        .adherents-child-hint {
          grid-column: 1 / -1;
          margin-top: -4px;
          font-size: 12px;
          color: #8f211c;
        }

        .adherents-treasury-note {
          display: flex;
          gap: 8px;
          align-items: flex-start;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f7f2eb;
          color: #6f6663;
          font-size: 12px;
          line-height: 1.45;
        }

        .adherents-form-error {
          margin: 0;
        }

        .adherents-shared-warning {
          display: grid;
          gap: 6px;
          padding: 12px 14px;
          border: 1px solid #ead9b8;
          border-radius: 10px;
          background: #fffaf0;
          color: #72551e;
          font-size: 13px;
        }

        .adherents-shared-warning span {
          font-size: 12px;
        }

        .adherents-shared-warning div {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 4px;
        }

        .adherents-error {
          margin-bottom: 18px;
        }

        .adherents-summary {
          padding: 22px;
          margin-bottom: 18px;
        }

        .adherents-summary-grid {
          display: grid;
          grid-template-columns: 220px minmax(0, 1fr);
          gap: 24px;
          align-items: stretch;
        }

        .adherents-stat {
          display: flex;
          flex-direction: column;
          justify-content: center;
          padding: 8px 12px;
        }

        .adherents-class-title {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 12px;
        }

        .adherents-class-list {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .adherents-class-badge {
          padding: 7px 10px;
        }

        .adherents-search {
          width: 320px;
          max-width: 100%;
          position: relative;
        }

        .adherents-search-icon {
          position: absolute;
          left: 11px;
          top: 11px;
          color: #756a67;
          pointer-events: none;
        }

        .adherents-search .input {
          padding-left: 34px;
        }

        .adherents-table-wrap {
          overflow-x: auto;
        }

        .adherents-mobile-list {
          display: none;
        }

        .adherent-name-button {
          border: none;
          background: transparent;
          padding: 0;
          margin: 0;
          cursor: pointer;
          color: #241c1b;
          font-weight: 700;
          text-align: left;
          text-decoration: underline;
          text-decoration-color: #d8c8bd;
          text-underline-offset: 3px;
        }

        .adherent-missing {
          display: inline-flex;
          vertical-align: -2px;
          margin-left: 6px;
          color: #d97706 !important;
          cursor: help;
        }

        .adherent-missing-text {
          color: #b45309 !important;
          font-weight: 700;
        }

        .adherent-contact {
          font-size: 10px;
          color: #756a67;
          margin-top: 3px;
        }

        .adherent-children-list {
          display: grid;
          gap: 3px;
        }

        .adherent-children-list span {
          font-size: 11px;
        }

        .adherents-empty {
          text-align: center;
          padding: 42px 20px;
        }

        .adherents-empty h3 {
          margin: 12px 0 4px;
        }

        .adherents-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(36, 28, 27, 0.45);
          z-index: 100;
          display: grid;
          place-items: center;
          padding: 20px;
        }

        .adherents-modal {
          width: min(900px, 100%);
          max-height: calc(100vh - 40px);
          overflow-y: auto;
          padding: 24px;
        }

        .adherents-form {
          display: grid;
          gap: 22px;
        }

        .adherents-fields-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          margin-top: 12px;
        }

        .adherents-subsection-head {
          margin-bottom: 10px;
        }

        .adherents-children-form {
          display: grid;
          gap: 8px;
        }

        .adherents-child-row {
          display: grid;
          grid-template-columns: 1fr 1fr 180px auto;
          gap: 8px;
        }

        .adherents-participation {
          display: grid;
          gap: 10px;
          margin-top: 12px;
        }

        .adherents-label {
          font-size: 12px;
          font-weight: 700;
        }

        .adherents-radio-group,
        .adherents-checkbox-group {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
        }

        .adherents-checkbox-group {
          gap: 20px;
        }

        .adherents-payment-grid {
          display: grid;
          grid-template-columns: 180px 180px 1fr 1fr;
          gap: 12px;
          margin-top: 12px;
          min-width: 0;
        }

        .adherents-field-label {
          font-size: 12px;
          display: grid;
          gap: 6px;
          min-width: 0;
        }

        .adherents-date-input {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        .adherents-date-input-empty {
  height: 42px !important;
  min-height: 42px !important;
}

        .adherents-cheque-field {
          margin-top: 12px;
          max-width: 280px;
        }

        .adherents-form-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          border-top: 1px solid #eadfd4;
          padding-top: 18px;
        }

        .adherent-mobile-card {
          width: 100%;
          border: 1px solid #eadfd4;
          background: #fff;
          border-radius: 12px;
          padding: 14px;
          text-align: left;
          color: #241c1b;
          cursor: pointer;
          display: grid;
          gap: 12px;
        }

        .adherent-mobile-card-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: flex-start;
        }

        .adherent-mobile-card-head > div {
          min-width: 0;
          display: grid;
          gap: 3px;
        }

        .adherent-mobile-card-head strong {
          font-size: 14px;
        }

        .adherent-mobile-card-head span {
          font-size: 10px;
          color: #756a67;
          overflow-wrap: anywhere;
        }

        .adherent-mobile-edit {
          flex: 0 0 auto;
          font-size: 10px !important;
          font-weight: 700;
          color: #756a67 !important;
        }

        .adherent-mobile-children {
          display: grid;
          gap: 3px;
          font-size: 11px;
        }

        .adherent-mobile-label {
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          font-weight: 700;
          color: #756a67;
          margin-bottom: 2px;
        }

        .adherent-mobile-badges {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        @media (max-width: 760px) {
          .adherents-topbar {
            align-items: flex-start;
          }

          .adherents-topbar-action {
            width: auto;
          }

          .adherents-topbar-action .btn {
            width: auto;
            justify-content: center;
            white-space: nowrap;
          }

          .adherents-summary {
            padding: 16px;
          }

          .adherents-summary-grid {
            grid-template-columns: 1fr;
            gap: 18px;
          }

          .adherents-stat {
            padding: 0;
          }

          .adherents-list-head {
            display: grid;
            gap: 14px;
          }

          .adherents-search {
            width: 100%;
          }

          .adherents-table-wrap {
            display: none;
          }

          .adherents-mobile-list {
            display: grid;
            gap: 10px;
          }

          .adherents-modal-backdrop {
            padding: 8px;
            place-items: start center;
          }

          .adherents-modal {
            width: 100%;
            max-height: calc(100vh - 16px);
            padding: 18px;
            border-radius: 12px;
          }

          .adherents-modal-head {
            align-items: flex-start;
          }

          .adherents-fields-grid {
            grid-template-columns: 1fr;
          }

          .adherents-subsection-head {
            display: grid;
            gap: 10px;
          }

          .adherents-subsection-head .btn {
            width: 100%;
            justify-content: center;
          }

          .adherents-child-row {
            grid-template-columns: 1fr;
            gap: 8px;
            padding: 10px;
            border: 1px solid #eadfd4;
            border-radius: 10px;
          }

          .adherents-child-row .btn {
            width: 100%;
            justify-content: center;
          }

          .adherents-radio-group,
          .adherents-checkbox-group {
            display: grid;
            gap: 10px;
          }

          .adherents-payment-grid {
            grid-template-columns: minmax(0, 1fr);
          }

          .adherents-date-input {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            display: block !important;
            -webkit-appearance: none !important;
            appearance: none !important;
          }

          .adherents-cheque-field {
            max-width: none;
          }

          .adherents-form-actions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .adherents-form-actions .btn {
            width: 100%;
            justify-content: center;
          }
        }

        @media (min-width: 761px) and (max-width: 1050px) {
          .adherents-payment-grid {
            grid-template-columns: 1fr 1fr;
          }

          .adherents-child-row {
            grid-template-columns: 1fr 1fr 180px auto;
          }
        }

        @media (max-width: 480px) {
          .adherents-summary {
            padding: 14px;
          }

          .adherents-modal {
            padding: 15px;
          }

          .adherent-mobile-card {
            padding: 12px;
          }
        }
      `}</style>
    </>
  );
}
