-- Reskin: database for accounts + cloud saving.
-- Run this once in your Supabase project: SQL Editor → New query → paste → Run.

-- Built sites (one row per project)
create table if not exists public.projects (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null,
  name       text not null default 'My site',
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Saved components (uiverse / MUI / 21st.dev / pasted)
create table if not exists public.components (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null,
  collection text not null default 'My kit',
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Row level security: everyone can only see and change their own rows.
alter table public.projects   enable row level security;
alter table public.components enable row level security;

drop policy if exists "own projects"   on public.projects;
drop policy if exists "own components" on public.components;

create policy "own projects" on public.projects
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own components" on public.components
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Pro by account: one row per email with Pro. Add emails in the SQL Editor only, never in this file:
--   insert into public.pro_accounts (email) values ('someone@example.com');
create table if not exists public.pro_accounts (
  email      text primary key check (email = lower(email)),
  note       text,
  added_at   timestamptz not null default now()
);

alter table public.pro_accounts enable row level security;

-- An account can see only its own row. Nobody can add or change rows from the site; only the SQL Editor (service role) can.
drop policy if exists "see own pro row" on public.pro_accounts;
create policy "see own pro row" on public.pro_accounts
  for select to authenticated
  using (email = lower(auth.jwt() ->> 'email'));

-- Lets a signed-in person delete their own account. Their rows go with it (on delete cascade), and so does their email in pro_accounts.
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$ begin delete from public.pro_accounts where email = (select lower(u.email) from auth.users u where u.id = auth.uid()); delete from auth.users where id = auth.uid(); end; $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
