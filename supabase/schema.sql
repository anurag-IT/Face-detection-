-- =============================================================================
-- SENTINEL — Supabase schema, RLS policies, storage buckets
-- Run this in the Supabase SQL Editor (one shot). Safe to re-run.
-- =============================================================================

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
do $$ begin
  create type user_role as enum ('admin', 'operator');
exception when duplicate_object then null; end $$;

do $$ begin
  create type priority_level as enum ('high', 'medium', 'low');
exception when duplicate_object then null; end $$;

do $$ begin
  create type gender_type as enum ('male', 'female', 'other', 'unknown');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- profiles  (1:1 with auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       user_role not null default 'operator',
  full_name  text,
  org        text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- watchlist
-- ----------------------------------------------------------------------------
create table if not exists public.watchlist (
  id                  uuid primary key default gen_random_uuid(),
  created_by          uuid not null references auth.users(id) on delete cascade,
  name                text not null,
  crime               text,
  fir_number          text,
  last_known_location text,
  priority            priority_level not null default 'medium',
  age                 int,
  gender              gender_type not null default 'unknown',
  mug_url             text,
  created_at          timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- face_samples  (128-d descriptors live here as float8[])
-- ----------------------------------------------------------------------------
create table if not exists public.face_samples (
  id           uuid primary key default gen_random_uuid(),
  watchlist_id uuid not null references public.watchlist(id) on delete cascade,
  image_url    text,
  descriptor   float8[] not null,
  created_at   timestamptz not null default now()
);
create index if not exists face_samples_watchlist_idx
  on public.face_samples(watchlist_id);

-- ----------------------------------------------------------------------------
-- detections
-- ----------------------------------------------------------------------------
create table if not exists public.detections (
  id           uuid primary key default gen_random_uuid(),
  watchlist_id uuid not null references public.watchlist(id) on delete cascade,
  operator_id  uuid not null references auth.users(id) on delete cascade,
  confidence   double precision not null,
  lat          double precision,
  lng          double precision,
  frame_url    text,
  camera_label text,
  detected_at  timestamptz not null default now()
);
create index if not exists detections_detected_at_idx
  on public.detections(detected_at desc);

-- ----------------------------------------------------------------------------
-- Helper: is the current user an admin?  (SECURITY DEFINER avoids RLS recursion)
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- Auto-create a profile row when a user signs up.
-- The signup form passes role/full_name/org in raw_user_meta_data.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name, org)
  values (
    new.id,
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'operator'),
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'org'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- Row-Level Security
-- ============================================================================
alter table public.profiles     enable row level security;
alter table public.watchlist    enable row level security;
alter table public.face_samples enable row level security;
alter table public.detections   enable row level security;

-- profiles: a user sees/edits their own; admins see all
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update using (id = auth.uid());

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert with check (id = auth.uid());

-- watchlist: any authenticated user can read; only admins write
drop policy if exists watchlist_select_auth on public.watchlist;
create policy watchlist_select_auth on public.watchlist
  for select using (auth.role() = 'authenticated');

drop policy if exists watchlist_admin_insert on public.watchlist;
create policy watchlist_admin_insert on public.watchlist
  for insert with check (public.is_admin() and created_by = auth.uid());

drop policy if exists watchlist_admin_update on public.watchlist;
create policy watchlist_admin_update on public.watchlist
  for update using (public.is_admin());

drop policy if exists watchlist_admin_delete on public.watchlist;
create policy watchlist_admin_delete on public.watchlist
  for delete using (public.is_admin());

-- face_samples: any authenticated user can read (operators need descriptors);
-- only admins write
drop policy if exists samples_select_auth on public.face_samples;
create policy samples_select_auth on public.face_samples
  for select using (auth.role() = 'authenticated');

drop policy if exists samples_admin_insert on public.face_samples;
create policy samples_admin_insert on public.face_samples
  for insert with check (public.is_admin());

drop policy if exists samples_admin_delete on public.face_samples;
create policy samples_admin_delete on public.face_samples
  for delete using (public.is_admin());

-- detections: operators insert their own; admins read all; an operator can read
-- the rows they created
drop policy if exists detections_insert_own on public.detections;
create policy detections_insert_own on public.detections
  for insert with check (operator_id = auth.uid());

drop policy if exists detections_select on public.detections;
create policy detections_select on public.detections
  for select using (operator_id = auth.uid() or public.is_admin());

-- ============================================================================
-- Storage buckets  (public read; writes gated by policies below)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('mugshots', 'mugshots', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('frames', 'frames', true)
on conflict (id) do nothing;

-- mugshots: admins upload, everyone (public) can read
drop policy if exists mugshots_admin_write on storage.objects;
create policy mugshots_admin_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'mugshots' and public.is_admin());

drop policy if exists mugshots_admin_delete on storage.objects;
create policy mugshots_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'mugshots' and public.is_admin());

-- frames: any authenticated user (operators) can upload a captured match frame
drop policy if exists frames_auth_write on storage.objects;
create policy frames_auth_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'frames');

-- Public read for both buckets is handled by the buckets being marked public.

-- ============================================================================
-- Realtime: let the admin detections feed stream inserts
-- ============================================================================
do $$ begin
  alter publication supabase_realtime add table public.detections;
exception when duplicate_object then null; end $$;
