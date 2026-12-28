-- 34_close_league_tables.sql  (database lock, part 2 of 2)
-- Run only after the site reads through the site_* functions of 33. Safe to run again.
-- Visitors and players can no longer read the league tables directly. Organizers keep just enough to edit.

-- used by the "leave an open league" delete rule, which can no longer read the leagues table itself
create or replace function public.league_is_open(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leagues where id = p_league and status = 'open');
$$;

drop policy if exists lp_delete on public.league_participants;
create policy lp_delete on public.league_participants for delete
  using (public.can_manage_league(league_id) or (user_id = auth.uid() and public.league_is_open(league_id)));

-- rows: organizers only (players also keep their own entry)
drop policy if exists leagues_read on public.leagues;
create policy leagues_read on public.leagues for select using (public.can_manage_league(id));
drop policy if exists lm_read on public.league_matches;
create policy lm_read on public.league_matches for select using (public.can_manage_league(league_id));
drop policy if exists lp_read on public.league_participants;
create policy lp_read on public.league_participants for select using (public.can_manage_league(league_id) or user_id = auth.uid());

-- columns: scores and rules cannot be read directly by anyone; editing only needs the ids
revoke select on public.leagues, public.league_matches, public.league_snapshots from anon, authenticated;
grant select (id) on public.leagues to authenticated;
grant select (id, league_id) on public.league_matches to authenticated;

-- score photos: were readable by any signed-in person
create or replace function public.can_read_league_proof(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_developer() or exists (
    select 1 from leagues l cross join lateral (select league_access(l.id) as acc) a
    where l.id::text = split_part(p_name, '/', 1) and not l.hide_scores
      and (a.acc in ('manager', 'player') or (a.acc = 'public' and not l.players_only and not l.players_only_details)));
$$;

drop policy if exists league_proofs_read on storage.objects;
create policy league_proofs_read on storage.objects for select
  using (bucket_id = 'league-proofs' and auth.uid() is not null and (owner_id = auth.uid()::text or public.can_read_league_proof(name)));

notify pgrst, 'reload schema';
