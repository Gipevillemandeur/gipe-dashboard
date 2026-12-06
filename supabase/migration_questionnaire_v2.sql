-- =====================================================================
-- QUESTIONNAIRE PARENTS — v2 : dates de début et de fin
-- À lancer APRÈS migration_questionnaire_v1.sql (on peut le relancer).
-- =====================================================================

alter table public.gipe_surveys
  add column if not exists starts_on date,
  add column if not exists ends_on   date;

alter table public.gipe_surveys
  drop constraint if exists gipe_surveys_dates_check;

alter table public.gipe_surveys
  add constraint gipe_surveys_dates_check
  check (starts_on is null or ends_on is null or ends_on >= starts_on);

-- Vérification : doit afficher starts_on et ends_on
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'gipe_surveys'
  and column_name in ('starts_on', 'ends_on')
order by column_name;
