-- 21_restore_points.sql
-- History and restore: list a league's restore points (without loading their full contents) and save one by hand.
-- Going back uses the existing restore_league_snapshot(). Only people who can manage the league may use these. Safe to run again.

create or replace function public.league_restore_points(p_league uuid)
returns table(id uuid, label text, created_at timestamptz, by_name text, players int, matches int, results int)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  return query
    select s.id, s.label, s.created_at,
      (select pr.full_name::text from public.profiles pr where pr.id = s.created_by),
      (select count(*)::int from jsonb_array_elements(s.participants) e where coalesce((e->>'withdrawn')::boolean, false) = false),
      (select count(*)::int from jsonb_array_elements(s.matches) e where e->>'b_id' is not null and coalesce(e->>'status','') <> 'void'),
      (select count(*)::int from jsonb_array_elements(s.matches) e where e->>'b_id' is not null and e->>'status' in ('confirmed','walkover'))
    from public.league_snapshots s where s.league_id = p_league order by s.created_at desc;
end $$;

create or replace function public.league_save_restore_point(p_league uuid, p_label text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  perform public.league_take_snapshot(p_league, coalesce(nullif(btrim(p_label), ''), 'Saved by hand'));
  return 'Restore point saved.';
end $$;
