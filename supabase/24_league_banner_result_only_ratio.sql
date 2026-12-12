-- 24_league_banner_result_only_ratio.sql
-- 1. A banner image for a league (a link, or a file in the site's assets folder).
-- 2. "Result only": record who won (or a draw) when the score was not posted.
-- 3. Rank a league by win ratio (matches won / matches played). Safe to run again.

alter table public.leagues add column if not exists image_url text;

alter table public.league_matches add column if not exists no_score boolean not null default false;

alter table public.leagues drop constraint if exists leagues_rank_by_check;
alter table public.leagues add constraint leagues_rank_by_check check (rank_by in ('games','sets','points','ratio'));

-- Record a result without a score: p_result is 'a' (first player won), 'b' (second player won) or 'draw'.
create or replace function public.league_set_result_only(p_match uuid, p_result text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare m public.league_matches; l public.leagues;
begin
  select * into m from public.league_matches where id = p_match;
  if not found then raise exception 'Match not found.'; end if;
  if not public.can_manage_league(m.league_id) then raise exception 'Not allowed.'; end if;
  if m.b_id is null then raise exception 'A bye has no opponent.'; end if;
  if p_result not in ('a','b','draw') then raise exception 'Choose who won, or a draw.'; end if;
  select * into l from public.leagues where id = m.league_id;
  perform public.league_take_snapshot(m.league_id, 'Before recording a result');
  update public.league_matches set status = 'confirmed', no_score = true, sets = '[]'::jsonb,
    a_games = case when p_result = 'a' then 1 else 0 end, b_games = case when p_result = 'b' then 1 else 0 end, a_sets = 0, b_sets = 0, walkover_winner = null,
    confirmed_by = auth.uid(), confirmed_at = now(), updated_by = auth.uid(), updated_at = now() where id = p_match;
  perform public.advance_league(m.league_id);
  perform public.log_event('league result recorded', l.name, jsonb_build_object('match', p_match, 'result', p_result));
  return case p_result when 'draw' then 'Recorded as a draw.' else 'Result recorded.' end;
end $$;

-- Resetting a match also clears "result only".
create or replace function public.league_reset_match(p_match uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare m public.league_matches;
begin
  select * into m from public.league_matches where id = p_match;
  if not found then raise exception 'Match not found.'; end if;
  if not public.can_manage_league(m.league_id) then raise exception 'Not allowed.'; end if;
  if m.b_id is null then raise exception 'That is a bye. Use Remove to take it away.'; end if;
  perform public.league_take_snapshot(m.league_id, 'Before resetting a match');
  update public.league_matches set status = 'scheduled', no_score = false, sets = '[]'::jsonb, a_games = null, b_games = null, a_sets = 0, b_sets = 0, walkover_winner = null,
    reported_by = null, reported_at = null, confirmed_by = null, confirmed_at = null, dispute_note = null, proof_path = null, updated_by = auth.uid(), updated_at = now() where id = p_match;
  update public.leagues set status = 'in_progress', finished_at = null where id = m.league_id and status = 'finished';
  perform public.log_event('league match reset', p_match::text, '{}'::jsonb);
  return 'Match reset. It can be played again.';
end $$;
