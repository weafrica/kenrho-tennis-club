-- 39: the Help panel shows whoever is appointed secretary now. Only name and phone are returned.
create or replace function public.site_secretary() returns table (name text, phone text)
language sql stable security definer set search_path = public as $$
  select full_name, phone from profiles where role = 'secretary' and coalesce(phone, '') <> '' limit 1;
$$;
grant execute on function public.site_secretary() to anon, authenticated;
