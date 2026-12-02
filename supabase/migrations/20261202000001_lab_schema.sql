-- Bloodwork Wizard: core schema

-- Profile per auth user (sex/birth date are used for default reference ranges and eGFR)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  sex text check (sex in ('m','f')),
  birth_date date,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Global analyte catalog (read-only for users)
create table public.analytes (
  code text primary key,
  name text not null,
  category text not null,
  unit text not null,                       -- canonical unit
  unit_factors jsonb not null default '{}', -- {"unit": factor} or {"unit": [factor, offset]} -> canonical = v*factor+offset
  synonyms text[] not null default '{}',
  ref_low_m numeric, ref_high_m numeric,
  ref_low_f numeric, ref_high_f numeric,
  decimals int not null default 1,
  sort_order int not null default 0,
  description text
);

-- User-learned name -> analyte mappings
create table public.user_analyte_aliases (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alias text not null,           -- normalized raw name (lowercase, trimmed)
  unit text not null default '', -- normalized unit, '' = any
  analyte_code text not null references public.analytes(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, alias, unit)
);

create table public.lab_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  report_date date not null,
  lab_name text,
  title text,
  notes text,
  extraction_method text,
  created_at timestamptz not null default now()
);
create index lab_reports_user_date_idx on public.lab_reports (user_id, report_date);

create table public.lab_values (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.lab_reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  analyte_code text references public.analytes(code) on delete set null,
  raw_name text not null,
  value numeric,
  value_text text,
  comparator text check (comparator in ('<','>','<=','>=')),
  unit text,
  value_canonical numeric,
  ref_low numeric,
  ref_high numeric,
  ref_text text,
  flag text,
  sort_order int not null default 0
);
create index lab_values_report_idx on public.lab_values (report_id);
create index lab_values_user_analyte_idx on public.lab_values (user_id, analyte_code);

-- Usage log for the AI extraction (rate limiting)
create table public.extraction_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  input_tokens int,
  output_tokens int,
  image_count int not null default 0
);
create index extraction_log_user_time_idx on public.extraction_log (user_id, created_at);

-- RLS
alter table public.profiles enable row level security;
alter table public.analytes enable row level security;
alter table public.user_analyte_aliases enable row level security;
alter table public.lab_reports enable row level security;
alter table public.lab_values enable row level security;
alter table public.extraction_log enable row level security;

create policy "own profile select" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "catalog readable" on public.analytes for select to authenticated using (true);

create policy "own aliases" on public.user_analyte_aliases for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own reports" on public.lab_reports for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own values" on public.lab_values for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.lab_reports r where r.id = report_id and r.user_id = (select auth.uid()))
  );

create policy "own log select" on public.extraction_log for select to authenticated using (user_id = (select auth.uid()));
create policy "own log insert" on public.extraction_log for insert to authenticated with check (user_id = (select auth.uid()));
