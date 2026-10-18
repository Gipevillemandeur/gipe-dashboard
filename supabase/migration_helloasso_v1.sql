-- =====================================================================
-- GIPE Dashboard — HelloAsso
-- A exécuter UNE fois dans Supabase → SQL Editor
-- (après migration_tresorerie_v4.sql).
--
-- 1. Nouveau « compte » 'helloasso' : paiements en ligne reçus par
--    HelloAsso mais pas encore versés sur le compte bancaire.
--    Comme les chèques : ils passent en banque au « versement reçu »
--    (date du versement dans deposited_at).
-- 2. Toute recette « paiement en ligne » arrive dans 'helloasso',
--    y compris les cotisations saisies dans Adhérents.
--    Les paiements en ligne déjà saisis cette année y passent aussi :
--    indique ensuite les versements reçus (Trésorerie → HelloAsso).
-- 3. Mémoire de l'import HelloAsso : chaque paiement n'est importé
--    qu'une seule fois.
-- 4. La clôture est refusée tant qu'il reste des paiements HelloAsso
--    à recevoir.
-- Sans danger si on le relance.
-- =====================================================================

alter table public.gipe_transactions
  drop constraint if exists gipe_transactions_account_check;

alter table public.gipe_transactions
  add constraint gipe_transactions_account_check
  check (account in ('bank', 'cash', 'cheques', 'helloasso')) not valid;

-- En attente (chèque ou HelloAsso) : forcément une recette.
alter table public.gipe_transactions
  drop constraint if exists gipe_transactions_cheques_check;

alter table public.gipe_transactions
  add constraint gipe_transactions_cheques_check
  check (account not in ('cheques', 'helloasso') or transaction_type = 'income') not valid;

/*
 * Cotisations (page Adhérents) :
 *   espèces → caisse ;
 *   chèque → chèques à remettre (banque une fois remis) ;
 *   paiement en ligne → HelloAsso à recevoir (banque une fois versé) ;
 *   le reste → banque.
 */
create or replace function public.gipe_membership_transaction_account()
returns trigger
language plpgsql
as $$
begin
  if new.membership_id is not null then
    new.transfer_to := null;

    if new.payment_method = 'cash' then
      new.account := 'cash';
      new.deposited_at := null;
    elsif new.payment_method = 'cheque' then
      new.account := case when new.deposited_at is not null then 'bank' else 'cheques' end;
    elsif new.payment_method = 'online' then
      new.account := case when new.deposited_at is not null then 'bank' else 'helloasso' end;
    else
      new.account := 'bank';
      new.deposited_at := null;
    end if;
  end if;

  return new;
end;
$$;

/*
 * Paiements en ligne déjà saisis cette année (pas encore marqués
 * « versés ») : ils passent dans « HelloAsso à recevoir ».
 */
update public.gipe_transactions t
set account = 'helloasso'
from public.school_years y
where y.id = t.school_year_id
  and y.is_active
  and t.transaction_type = 'income'
  and t.payment_method = 'online'
  and t.account = 'bank'
  and t.deposited_at is null;

/*
 * Clôture : refusée s'il reste des chèques à remettre
 * ou des paiements HelloAsso pas encore versés.
 */
create or replace function public.gipe_check_no_pending_cheques()
returns trigger
language plpgsql
as $$
declare
  v_cheques integer;
  v_helloasso integer;
begin
  if old.is_active and not new.is_active then
    select
      count(*) filter (where account = 'cheques'),
      count(*) filter (where account = 'helloasso')
    into v_cheques, v_helloasso
    from public.gipe_transactions
    where school_year_id = new.id;

    if v_cheques > 0 then
      raise exception 'Il reste % chèque(s) à remettre en banque : fais la remise (Trésorerie → Chèques à remettre) avant de clôturer l''année.', v_cheques;
    end if;

    if v_helloasso > 0 then
      raise exception 'Il reste % paiement(s) HelloAsso pas encore versé(s) sur le compte : indique les versements reçus (Trésorerie → HelloAsso à recevoir) avant de clôturer l''année.', v_helloasso;
    end if;
  end if;

  return new;
end;
$$;

/*
 * Mémoire de l'import HelloAsso (un paiement = une ligne).
 *   status : 'imported' (adhésion ou recette créée),
 *            'linked'   (relié à une saisie existante),
 *            'ignored'  (écarté volontairement).
 */
create table if not exists public.gipe_helloasso_items (
  helloasso_item_id bigint primary key,
  order_id          bigint,
  school_year_id    uuid references public.school_years(id) on delete cascade,
  form_slug         text,
  item_type         text,
  payer_name        text,
  amount            numeric(10, 2),
  paid_at           date,
  status            text not null check (status in ('imported', 'linked', 'ignored')),
  membership_id     uuid references public.gipe_memberships(id) on delete set null,
  transaction_id    uuid references public.gipe_transactions(id) on delete set null,
  cash_out_state    text,
  cash_out_date     date,
  cash_out_id       bigint,
  imported_by       text,
  imported_at       timestamptz not null default now()
);

create index if not exists gipe_helloasso_items_membership_idx
  on public.gipe_helloasso_items (membership_id);

create index if not exists gipe_helloasso_items_transaction_idx
  on public.gipe_helloasso_items (transaction_id);

alter table public.gipe_helloasso_items enable row level security;
revoke all on public.gipe_helloasso_items from anon, authenticated;

-- Vérification : nombre de paiements en ligne « à recevoir » cette année.
select count(*) as paiements_helloasso_a_recevoir, coalesce(sum(t.amount), 0) as montant
from public.gipe_transactions t
join public.school_years y on y.id = t.school_year_id and y.is_active
where t.account = 'helloasso';
