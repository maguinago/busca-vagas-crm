begin;

create table public.crm_applications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users(id) on delete cascade,
  source_id text not null,
  is_demo boolean not null default false,
  record jsonb not null check (jsonb_typeof(record) = 'object'),
  constraint crm_application_owner check (is_demo = (owner_id is null)),
  constraint crm_application_source unique nulls not distinct (owner_id, source_id)
);

alter table public.crm_applications enable row level security;
revoke all on public.crm_applications from public, anon, authenticated;
grant select on public.crm_applications to anon;
grant select, insert, update, delete on public.crm_applications to authenticated;

create policy crm_read_demo on public.crm_applications
  for select to anon, authenticated using (is_demo);

create policy crm_read_owned on public.crm_applications
  for select to authenticated using (owner_id = (select auth.uid()));

create policy crm_create_owned on public.crm_applications
  for insert to authenticated with check (owner_id = (select auth.uid()) and not is_demo);

create policy crm_update_owned on public.crm_applications
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and not is_demo);

create policy crm_delete_owned on public.crm_applications
  for delete to authenticated using (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public)
values ('crm-documents', 'crm-documents', false);

create policy crm_manage_owned_documents on storage.objects
  for all to authenticated
  using (
    bucket_id = 'crm-documents' and
    (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'crm-documents' and
    (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
