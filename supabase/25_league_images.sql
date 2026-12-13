-- 25_league_images.sql
-- Banner images for leagues. Pictures live in a public storage folder "league-images", one sub-folder per league (<league id>/<file>).
-- Anyone can look at a picture; only people who can manage that league (its creator, and the club admin) can add, replace or delete them.
-- Safe to run again.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('league-images', 'league-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create or replace function public.can_manage_league_image(p_name text)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_name !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/' then return false; end if;
  return public.can_manage_league(split_part(p_name, '/', 1)::uuid);
end $$;

drop policy if exists "league managers add images" on storage.objects;
create policy "league managers add images" on storage.objects for insert to authenticated
  with check (bucket_id = 'league-images' and public.can_manage_league_image(name));
drop policy if exists "league managers replace images" on storage.objects;
create policy "league managers replace images" on storage.objects for update to authenticated
  using (bucket_id = 'league-images' and public.can_manage_league_image(name)) with check (bucket_id = 'league-images' and public.can_manage_league_image(name));
drop policy if exists "league managers delete images" on storage.objects;
create policy "league managers delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'league-images' and public.can_manage_league_image(name));

-- The pictures are public, so reading them is open to everyone. This also lets the storage service find a file to replace or delete it.
drop policy if exists "league images are viewable" on storage.objects;
create policy "league images are viewable" on storage.objects for select to public using (bucket_id = 'league-images');
