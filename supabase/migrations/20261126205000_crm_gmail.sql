create table public.crm_gmail_connections (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  mailbox text not null,
  access_mode text not null check (access_mode in ('read', 'write')),
  encrypted_refresh text not null,
  updated_at timestamptz not null default now()
);

alter table public.crm_gmail_connections enable row level security;
revoke all on public.crm_gmail_connections from public, anon, authenticated;
grant select, insert, update, delete on public.crm_gmail_connections to authenticated;
create policy crm_manage_own_gmail on public.crm_gmail_connections
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
