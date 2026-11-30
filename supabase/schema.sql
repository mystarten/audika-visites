-- ============================================================
-- Audika Visites : schéma Supabase (Postgres)
-- À coller dans Supabase > SQL Editor > New query > Run.
-- Script ré-exécutable sans danger (create if not exists).
-- ============================================================
create extension if not exists pgcrypto;

create table if not exists regions (
  id   uuid primary key default gen_random_uuid(),
  name text not null
);

-- Personnes : rôle = 'ADMIN' | 'RR' | 'RS' (texte libre : on peut ajouter d'autres rôles, voir src/lib/roles.ts)
create table if not exists people (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  email        text,
  role         text not null default 'RS',
  region_id    uuid references regions(id) on delete set null,
  manager_id   uuid references people(id)  on delete set null,
  sector_name  text,
  auth_user_id uuid,                       -- réservé à la future connexion (Supabase Auth)
  created_at   timestamptz not null default now()
);

create table if not exists centers (
  id         uuid primary key default gen_random_uuid(),
  code       text,                          -- code centre (ex. C0595), clé des fichiers Excel / indicateurs
  name       text not null,
  city       text not null,
  department text not null default '',
  address    text,
  rs_id      uuid references people(id) on delete set null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists questions (
  id       uuid primary key default gen_random_uuid(),
  label    text not null,
  help     text,
  -- scale5 = note 1-5, scale10 = note 1-10, boolean = oui/non, choice = liste (voir options)
  type     text not null check (type in ('scale5', 'scale10', 'boolean', 'choice')),
  options  jsonb,                           -- choice : [{"key":"yes","label":"Oui","score":100}, ...]
  weight   numeric not null default 1,
  position int not null default 0,
  active   boolean not null default true
);

-- Une ligne = une visite. answers = { "<question_id>": 1..5 | 0/1 }, score = 0..100 figé à l'enregistrement.
create table if not exists visits (
  id         uuid primary key default gen_random_uuid(),
  center_id  uuid not null references centers(id) on delete cascade,
  rs_id      uuid references people(id) on delete set null,   -- RS du centre
  visited_by uuid references people(id) on delete set null,   -- personne qui a rempli (RS ou RR)
  visited_at timestamptz not null,
  answers    jsonb not null default '{}'::jsonb,
  snapshot   jsonb,                         -- code centre, secteur, région et indicateurs au moment de la visite
  score      numeric not null,
  comment    text,
  created_at timestamptz not null default now()
);
create index if not exists visits_center_idx on visits (center_id, visited_at desc);
create index if not exists visits_rs_idx on visits (rs_id, visited_at desc);

-- Signalements RR -> RS et suivi des actions
create table if not exists actions (
  id          uuid primary key default gen_random_uuid(),
  visit_id    uuid references visits(id) on delete set null,
  center_id   uuid not null references centers(id) on delete cascade,
  created_by  uuid references people(id) on delete set null,
  assigned_to uuid references people(id) on delete set null,
  message     text not null,
  status      text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  due_date    date,
  rs_response text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists actions_center_idx on actions (center_id);

-- Indicateurs mensuels par centre (alimentés par l'import Excel). id = "<code>|<YYYY-MM>"
create table if not exists indicators (
  id          text primary key,
  center_code text not null,
  month       date not null,
  i1          numeric,
  i2          numeric,
  i3          numeric
);
create index if not exists indicators_code_idx on indicators (center_code, month desc);

create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

-- Mise à niveau si une ancienne version du schéma avait déjà été exécutée
alter table centers   add column if not exists code text;
alter table questions add column if not exists options jsonb;
alter table visits    add column if not exists visited_by uuid references people(id) on delete set null;
alter table visits    add column if not exists snapshot jsonb;
alter table questions drop constraint if exists questions_type_check;
alter table questions add  constraint questions_type_check check (type in ('scale5', 'scale10', 'boolean', 'choice'));
create index if not exists centers_code_idx on centers (code);

-- ------------------------------------------------------------
-- Base d'analyse : 1 ligne par réponse (à brancher sur Power BI / Excel / Metabase...)
-- ------------------------------------------------------------
create or replace view v_visit_answers with (security_invoker = on) as
select
  v.id                          as visit_id,
  v.visited_at,
  coalesce(v.snapshot->>'region', r.name)        as region,
  coalesce(v.snapshot->>'sector', rs.sector_name) as sector,
  coalesce(v.snapshot->>'center_code', c.code)   as center_code,
  vb.name                       as visited_by,
  q.label                       as question,
  q.type                        as question_type,
  a.value                       as answer_raw,
  coalesce(o.label, a.value)    as answer_label,
  v.score                       as visit_score,
  v.snapshot->'indicators'->>'month'     as indicator_month,
  (v.snapshot->'indicators'->>'i1')::numeric as indicator_1,
  (v.snapshot->'indicators'->>'i2')::numeric as indicator_2,
  (v.snapshot->'indicators'->>'i3')::numeric as indicator_3
from visits v
join centers c            on c.id = v.center_id
left join people rs       on rs.id = c.rs_id
left join regions r       on r.id = rs.region_id
left join people vb       on vb.id = coalesce(v.visited_by, v.rs_id)
cross join lateral jsonb_each_text(v.answers) a(key, value)
join questions q          on q.id::text = a.key
left join lateral (
  select opt->>'label' as label
  from jsonb_array_elements(coalesce(q.options, '[]'::jsonb)) opt
  where q.type = 'choice' and opt->>'key' = a.value
  limit 1
) o on true;

-- ------------------------------------------------------------
-- Sécurité : VERSION TEST = accès ouvert à tout porteur de la clé "anon".
-- Ne PAS mettre de vraies données tant que l'authentification n'est pas en place.
-- ------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['regions','people','centers','questions','visits','actions','settings','indicators'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists test_open_access on %I', t);
    execute format('create policy test_open_access on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ------------------------------------------------------------
-- Temps réel : publier les tables pour que les écrans se mettent à jour en direct
-- (pas la table 'indicators' : import mensuel de milliers de lignes, rechargé à l'ouverture de l'app)
-- ------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['regions','people','centers','questions','visits','actions','settings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;
