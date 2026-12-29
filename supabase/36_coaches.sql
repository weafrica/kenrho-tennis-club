-- 36_coaches.sql: coaches managed by admins; each coach edits their own page. Safe to run again.
create table if not exists public.coaches (
  id uuid primary key default gen_random_uuid(),
  name text not null, title text, bio text, phone text, email text,
  lessons text, rates text, times text,
  photo_url text, extra_url text,
  login_email text,             -- the account that may edit this page
  is_past boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.coaches enable row level security;

create or replace function public.is_coach_admin() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(is_site_admin() or is_developer(), false); $$;

-- visitors read through this, so login emails stay private
create or replace function public.site_coaches() returns setof public.coaches
language sql stable security definer set search_path = public as $$
  select (jsonb_populate_record(c, case when is_coach_admin() then '{}'::jsonb
    else jsonb_build_object('login_email', case when lower(c.login_email) = lower(auth.jwt() ->> 'email') then c.login_email end) end)).*
  from coaches c order by c.created_at;
$$;

drop policy if exists coaches_read on public.coaches;
create policy coaches_read on public.coaches for select using (is_coach_admin() or lower(login_email) = lower(auth.jwt() ->> 'email'));
drop policy if exists coaches_add on public.coaches;
create policy coaches_add on public.coaches for insert with check (is_coach_admin());
drop policy if exists coaches_edit on public.coaches;
create policy coaches_edit on public.coaches for update
  using (is_coach_admin() or (not is_past and lower(login_email) = lower(auth.jwt() ->> 'email')))
  with check (is_coach_admin() or lower(login_email) = lower(auth.jwt() ->> 'email'));

-- only admins move a coach to past coaches or change who can edit
create or replace function public.guard_coach() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_coach_admin() then new.is_past := old.is_past; new.login_email := old.login_email; end if;
  return new;
end $$;
drop trigger if exists coaches_guard on public.coaches;
create trigger coaches_guard before update on public.coaches for each row execute function public.guard_coach();

insert into storage.buckets (id, name, public) values ('coach-photos', 'coach-photos', true) on conflict (id) do nothing;
drop policy if exists coach_photos_add on storage.objects;
create policy coach_photos_add on storage.objects for insert with check (bucket_id = 'coach-photos'
  and (public.is_coach_admin() or exists (select 1 from public.coaches c where c.id::text = split_part(storage.objects.name, '/', 1))));

insert into public.coaches (name, title, bio, phone, email, lessons, rates, times)
select 'Pilate Ngwenya', 'Head coach, Sweatennis Academy',
  'Coaching since 1996, a level 2 national coach and registered chair umpire, Coach Pilate has represented KenRho Park Tennis Club at various leagues and tournaments, and has been involved in development programmes including Get Ahead and Move It.',
  '076 433 0722', 'sweatennisacademy@gmail.com',
  E'Private lessons: one-on-one for children and adults.\nGroup lessons: small groups of similar ability.\nJunior development squad.',
  'Contact the coach for current lesson rates.', 'Arranged directly with the coach. Courts are open daily, 6am to 6pm.'
where not exists (select 1 from public.coaches);
notify pgrst, 'reload schema';
