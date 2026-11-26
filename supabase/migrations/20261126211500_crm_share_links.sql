create table public.crm_share_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (length(label) between 1 and 100),
  source text not null check (source ~ '^[a-z0-9][a-z0-9_-]{0,49}$'),
  medium text not null check (medium in ('application', 'email', 'social', 'portfolio', 'referral', 'other')),
  visits integer not null default 0,
  created_at timestamptz not null default now(),
  last_visit_at timestamptz
);

alter table public.crm_share_links enable row level security;
revoke all on public.crm_share_links from public, anon, authenticated;
grant select, insert (label, source, medium) on public.crm_share_links to authenticated;
create policy crm_list_owned_share_links on public.crm_share_links
  for select to authenticated using (owner_id = (select auth.uid()));
create policy crm_create_owned_share_links on public.crm_share_links
  for insert to authenticated with check (owner_id = (select auth.uid()));

create function public.crm_record_share_visit(link_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.crm_share_links
  set visits = visits + 1, last_visit_at = now()
  where id = link_id;
$$;

revoke all on function public.crm_record_share_visit(uuid) from public, anon, authenticated;
grant execute on function public.crm_record_share_visit(uuid) to anon;
