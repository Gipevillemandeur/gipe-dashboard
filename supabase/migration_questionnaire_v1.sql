-- =====================================================================
-- GIPE Dashboard — Questionnaire de préparation des conseils de classe
-- A exécuter UNE fois dans Supabase → SQL Editor.
--
-- 1. Questionnaires (un par trimestre) : questions modifiables,
--    lien public pour les parents, ouvert / fermé.
-- 2. Réponses des parents (classe par classe).
-- 3. Parents qui vont au conseil de chaque classe (1 ou 2).
-- 4. Envois « remarques + code » (date et destinataires).
-- Tout est rattaché à l'année scolaire : supprimé avec elle lors du
-- ménage automatique des anciennes années.
-- Sans danger si on le relance.
-- =====================================================================

create table if not exists public.gipe_surveys (
  id             uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references public.school_years(id) on delete cascade,
  title          text not null,
  intro          text,
  questions      jsonb not null default '[]'::jsonb,
  status         text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  public_token   text not null unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.gipe_survey_responses (
  id           uuid primary key default gen_random_uuid(),
  survey_id    uuid not null references public.gipe_surveys(id) on delete cascade,
  class_id     uuid references public.classes(id) on delete set null,
  class_name   text,
  student_name text,
  answers      jsonb not null default '{}'::jsonb,
  sender_hash  text,
  created_at   timestamptz not null default now()
);

create index if not exists gipe_survey_responses_survey_idx
  on public.gipe_survey_responses (survey_id, class_id);

create index if not exists gipe_survey_responses_sender_idx
  on public.gipe_survey_responses (sender_hash, created_at);

create table if not exists public.gipe_class_delegates (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  position     smallint not null check (position in (1, 2)),
  name         text not null,
  email        text,
  phone        text,
  adherent_id  uuid references public.gipe_adherents(id) on delete set null,
  updated_at   timestamptz not null default now(),
  unique (class_id, position)
);

create table if not exists public.gipe_survey_sends (
  id          uuid primary key default gen_random_uuid(),
  survey_id   uuid references public.gipe_surveys(id) on delete cascade,
  class_id    uuid not null references public.classes(id) on delete cascade,
  recipients  text,
  recipient_count integer not null default 0,
  responses   integer not null default 0,
  sent_by     text,
  sent_at     timestamptz not null default now()
);

alter table public.gipe_survey_sends
  add column if not exists recipient_count integer not null default 0;

create index if not exists gipe_survey_sends_class_idx
  on public.gipe_survey_sends (class_id, sent_at desc);

-- Lisibles uniquement par le serveur du dashboard.
alter table public.gipe_surveys enable row level security;
alter table public.gipe_survey_responses enable row level security;
alter table public.gipe_class_delegates enable row level security;
alter table public.gipe_survey_sends enable row level security;

revoke all on public.gipe_surveys from anon, authenticated;
revoke all on public.gipe_survey_responses from anon, authenticated;
revoke all on public.gipe_class_delegates from anon, authenticated;
revoke all on public.gipe_survey_sends from anon, authenticated;

-- Vérification : 4 tables créées.
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('gipe_surveys', 'gipe_survey_responses', 'gipe_class_delegates', 'gipe_survey_sends')
order by table_name;
