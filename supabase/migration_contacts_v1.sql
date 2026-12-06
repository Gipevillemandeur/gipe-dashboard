-- =====================================================================
-- GIPE Dashboard — Contacts Gmail des adhérents
-- A exécuter UNE fois dans Supabase → SQL Editor.
--
-- 1. Chaque fiche adhérent garde le contact Gmail qui lui correspond
--    (pour ne jamais créer deux fois le même contact, d'une année
--    sur l'autre).
-- 2. Chaque adhésion note quand elle a été envoyée vers Gmail.
-- 3. Liste des groupes Gmail créés pour l'année (« Adhérents GIPE »,
--    « GIPE – 6A »…) : ils sont supprimés à la clôture, les contacts
--    restent.
-- Sans danger si on le relance.
-- =====================================================================

alter table public.gipe_adherents
  add column if not exists google_contact text;

alter table public.gipe_memberships
  add column if not exists google_synced_at timestamptz;

create table if not exists public.gipe_google_groups (
  id             uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references public.school_years(id) on delete cascade,
  name           text not null,
  resource_name  text not null,
  created_at     timestamptz not null default now(),
  unique (school_year_id, name)
);

alter table public.gipe_google_groups enable row level security;
revoke all on public.gipe_google_groups from anon, authenticated;

-- Vérification : nombre d'adhésions de l'année à envoyer vers Gmail.
select count(*) as adhesions_a_envoyer_vers_gmail
from public.gipe_memberships m
join public.school_years y on y.id = m.school_year_id and y.is_active
where m.google_synced_at is null;
