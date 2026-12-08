-- =====================================================================
-- CONSEILS DE CLASSE — v3 :
--  • date et heure du conseil de chaque classe ;
--  • adresses e-mail du collège mémorisées (bouton « Envoyer la liste au collège »).
-- Table privée : ni le site public ni les comptes connectés n'y ont accès.
-- On peut relancer ce fichier sans risque.
-- =====================================================================

create table if not exists public.gipe_private_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.gipe_private_settings enable row level security;
revoke all on public.gipe_private_settings from anon, authenticated;

-- L'envoi au collège ne concerne pas une seule classe : la classe devient facultative
-- dans l'historique des envois (sert au compteur des 90 e-mails par jour).
alter table public.gipe_survey_sends alter column class_id drop not null;

-- Date et heure du (prochain) conseil de chaque classe
create table if not exists public.gipe_class_councils (
  class_id    uuid primary key references public.classes(id) on delete cascade,
  council_date date,
  council_time time,
  updated_at  timestamptz not null default now()
);

alter table public.gipe_class_councils enable row level security;
revoke all on public.gipe_class_councils from anon, authenticated;

-- Vérification : doit afficher gipe_class_councils et gipe_private_settings
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('gipe_private_settings', 'gipe_class_councils')
order by table_name;
