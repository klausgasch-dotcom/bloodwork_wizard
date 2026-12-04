-- Features: app membership, events, personal targets, AI summaries, original files

-- 1) App membership: only members may use Bloodwork data (the auth pool is shared with other apps)
create table public.bw_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now()
);
create table public.bw_access_requests (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email text,
  message text,
  created_at timestamptz not null default now()
);
alter table public.bw_members enable row level security;
alter table public.bw_access_requests enable row level security;

create or replace function public.bw_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bw_members where user_id = (select auth.uid()))
$$;
create or replace function public.bw_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bw_members where user_id = (select auth.uid()) and role = 'admin')
$$;
revoke execute on function public.bw_is_member() from public, anon;
revoke execute on function public.bw_is_admin() from public, anon;
grant execute on function public.bw_is_member() to authenticated;
grant execute on function public.bw_is_admin() to authenticated;

create policy "see own membership or admin" on public.bw_members for select to authenticated
  using (user_id = (select auth.uid()) or (select public.bw_is_admin()));
create policy "request own access" on public.bw_access_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select public.bw_is_member()));
create policy "see own request or admin" on public.bw_access_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.bw_is_admin()));
create policy "withdraw own request or admin" on public.bw_access_requests for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.bw_is_admin()));

create or replace function public.bw_grant_access(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bw_is_admin() then raise exception 'not allowed'; end if;
  insert into public.bw_members (user_id) values (target) on conflict do nothing;
  delete from public.bw_access_requests where user_id = target;
end $$;
revoke execute on function public.bw_grant_access(uuid) from public, anon;
grant execute on function public.bw_grant_access(uuid) to authenticated;

-- existing Bloodwork users keep access; the earliest one becomes admin
insert into public.bw_members (user_id, role)
select u.id, case when row_number() over (order by u.created_at) = 1 then 'admin' else 'member' end
from auth.users u
where exists (select 1 from public.lab_reports r where r.user_id = u.id)
   or u.id = (select id from auth.users order by created_at limit 1)
on conflict do nothing;

-- tighten existing policies with the membership check
drop policy "own reports" on public.lab_reports;
create policy "own reports" on public.lab_reports for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));
drop policy "own values" on public.lab_values;
create policy "own values" on public.lab_values for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (
    user_id = (select auth.uid()) and (select public.bw_is_member())
    and exists (select 1 from public.lab_reports r where r.id = report_id and r.user_id = (select auth.uid()))
  );
drop policy "own aliases" on public.user_analyte_aliases;
create policy "own aliases" on public.user_analyte_aliases for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));
drop policy "own log insert" on public.extraction_log;
create policy "own log insert" on public.extraction_log for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));
alter table public.extraction_log add column kind text not null default 'extract';

-- 2) Events / notes on the timeline
create table public.lab_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_date date not null,
  end_date date,
  title text not null,
  category text not null default 'sonstiges' check (category in ('medikament','ergaenzung','erkrankung','lebensstil','sonstiges')),
  notes text,
  created_at timestamptz not null default now()
);
create index lab_events_user_date_idx on public.lab_events (user_id, event_date);
alter table public.lab_events enable row level security;
create policy "own events" on public.lab_events for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));

-- 3) Personal targets (analyte code or derived metric code)
create table public.user_targets (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  target_low numeric,
  target_high numeric,
  note text,
  updated_at timestamptz not null default now(),
  primary key (user_id, code),
  check (target_low is not null or target_high is not null)
);
alter table public.user_targets enable row level security;
create policy "own targets" on public.user_targets for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));

-- 4) AI summaries per report (cached)
create table public.report_summaries (
  report_id uuid primary key references public.lab_reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content jsonb not null,
  model text,
  created_at timestamptz not null default now()
);
alter table public.report_summaries enable row level security;
create policy "own summaries" on public.report_summaries for all to authenticated
  using (user_id = (select auth.uid()) and (select public.bw_is_member()))
  with check (user_id = (select auth.uid()) and (select public.bw_is_member()));

-- 5) Original files (private bucket, path = <user_id>/<report_id>/<file>)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-files', 'report-files', false, 26214400, array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;
create policy "bw files select" on storage.objects for select to authenticated
  using (bucket_id = 'report-files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bw_is_member()));
create policy "bw files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bw_is_member()));
create policy "bw files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'report-files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bw_is_member()));
