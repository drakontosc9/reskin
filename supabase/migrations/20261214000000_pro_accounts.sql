-- Reskin: Pro by account. Each row gives one email Pro (motion levels 3 and 4).
-- Run once in your Supabase project: SQL Editor -> New query -> paste -> Run.
-- Then give an account Pro with:  insert into public.pro_accounts (email) values ('someone@example.com');
-- Emails are not kept in this repository: add them in the SQL Editor only.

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
