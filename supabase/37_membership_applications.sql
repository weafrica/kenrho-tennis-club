-- 37: online membership forms. Private; the applicant and club officers only.
create table if not exists public.membership_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null, category text not null, phone text, email text,
  pdf_path text not null, drive_saved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.membership_applications enable row level security;
drop policy if exists ma_add on public.membership_applications;
create policy ma_add on public.membership_applications for insert with check (user_id = auth.uid() and split_part(pdf_path,'/',1) = auth.uid()::text);
drop policy if exists ma_read on public.membership_applications;
create policy ma_read on public.membership_applications for select using (user_id = auth.uid() or is_executive() or is_site_admin());
-- Google Drive link and secret: no policies, so only the server function can read it
create table if not exists public.drive_settings (id int primary key default 1 check (id = 1), url text, secret text);
alter table public.drive_settings enable row level security;
insert into storage.buckets (id, name, public) values ('applications', 'applications', false) on conflict (id) do nothing;
drop policy if exists app_pdf_add on storage.objects;
create policy app_pdf_add on storage.objects for insert with check (bucket_id = 'applications' and split_part(name,'/',1) = auth.uid()::text);
drop policy if exists app_pdf_read on storage.objects;
create policy app_pdf_read on storage.objects for select using (bucket_id = 'applications' and (split_part(name,'/',1) = auth.uid()::text or public.is_executive() or public.is_site_admin()));
