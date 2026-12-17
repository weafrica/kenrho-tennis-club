-- 28_players_cannot_report.sql
-- A league can be set so that only the organizers enter scores. Players then cannot enter, confirm, dispute or withdraw a score,
-- or claim a walkover. This is checked in the database, not just on the page. Safe to run again.
alter table public.leagues add column if not exists players_can_report boolean not null default true;

create or replace function public.league_players_report_ok(p_league uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select players_can_report from public.leagues where id = p_league), true) or public.can_manage_league(p_league) $$;

create or replace function public.report_league_result(p_match uuid, p_sets jsonb, p_proof text DEFAULT NULL::text, p_force boolean DEFAULT false)
 returns text language plpgsql security definer set search_path to 'public' as $function$
declare m public.league_matches; l public.leagues; mgr boolean; side text; err text;
begin
  select * into m from public.league_matches where id = p_match; if not found then raise exception 'Match not found.'; end if;
  select * into l from public.leagues where id = m.league_id; mgr := public.can_manage_league(m.league_id); side := public.league_side(p_match);
  if not mgr and not l.players_can_report then raise exception 'In this league the organizers enter the scores. Send your result to them.'; end if;
  if m.b_id is null then raise exception 'That is a bye.'; end if;
  if side is null and not mgr then raise exception 'Only the two players or the league admin can enter this score.'; end if;
  if m.status in ('confirmed','walkover') and not mgr then raise exception 'This result is already confirmed. Ask the league admin to correct it.'; end if;
  if m.status = 'reported' and not mgr and m.reported_by is distinct from auth.uid() then raise exception 'A score has already been entered. Confirm or dispute it instead.'; end if;
  err := public.league_validate_score(l.id, p_sets);
  if err is not null and not (mgr and p_force) then raise exception '%', err; end if;
  update public.league_matches set sets = p_sets, status = case when mgr then 'confirmed' else 'reported' end, reported_by = auth.uid(), reported_at = now(),
    confirmed_by = case when mgr then auth.uid() end, confirmed_at = case when mgr then now() end, proof_path = coalesce(nullif(p_proof,''), proof_path), dispute_note = null, played_on = current_date, updated_by = auth.uid(), updated_at = now() where id = p_match;
  if mgr then perform public.advance_league(l.id); end if;
  perform public.log_event(case when mgr then 'league result saved' else 'league score entered' end, l.name, jsonb_build_object('league', l.id, 'match', p_match));
  return case when mgr then 'Result saved.' else 'Score entered. Your opponent has ' || l.confirm_hours || ' hours to confirm or dispute it, then it counts automatically.' end;
end $function$;

create or replace function public.respond_league_result(p_match uuid, p_accept boolean, p_note text DEFAULT NULL::text)
 returns text language plpgsql security definer set search_path to 'public' as $function$
declare m public.league_matches; l public.leagues; mgr boolean; side text; rep_side text;
begin
  select * into m from public.league_matches where id = p_match; if not found then raise exception 'Match not found.'; end if;
  select * into l from public.leagues where id = m.league_id; mgr := public.can_manage_league(m.league_id); side := public.league_side(p_match);
  if not mgr and not l.players_can_report then raise exception 'In this league the organizers enter the scores. Send your result to them.'; end if;
  if m.status <> 'reported' then raise exception 'There is no score waiting for a reply.'; end if;
  rep_side := case when m.reported_by = (select user_id from public.league_participants where id = m.a_id) then 'a' else 'b' end;
  if not mgr and (side is null or side = rep_side) then raise exception 'Only the other player (or the league admin) can answer.'; end if;
  if p_accept then update public.league_matches set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(), updated_at = now() where id = p_match; perform public.advance_league(l.id);
  else update public.league_matches set status = 'disputed', dispute_note = left(p_note, 400), updated_at = now() where id = p_match; end if;
  perform public.log_event(case when p_accept then 'league score confirmed' else 'league score disputed' end, l.name, jsonb_build_object('league', l.id, 'match', p_match));
  return case when p_accept then 'Confirmed ✓' else 'Disputed. The league admin will sort it out.' end;
end $function$;

create or replace function public.cancel_league_report(p_match uuid)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.league_players_report_ok((select league_id from public.league_matches where id = p_match)) then raise exception 'In this league the organizers enter the scores.'; end if;
  update public.league_matches set status = 'scheduled', sets = '[]'::jsonb, a_games = null, b_games = null, a_sets = 0, b_sets = 0, reported_by = null, reported_at = null where id = p_match and status = 'reported' and reported_by = auth.uid();
end $function$;

create or replace function public.claim_league_walkover(p_match uuid)
 returns text language plpgsql security definer set search_path to 'public' as $function$
declare m public.league_matches; side text;
begin
  select * into m from public.league_matches where id = p_match; side := public.league_side(p_match);
  if not public.league_players_report_ok(m.league_id) then raise exception 'In this league the organizers enter the results. Tell them your opponent did not turn up.'; end if;
  if side is null then raise exception 'Only the two players can claim a walkover.'; end if;
  if m.status not in ('scheduled','disputed') then raise exception 'This match already has a result.'; end if;
  if m.due_at is null or m.due_at > now() then raise exception 'A walkover can only be claimed after the match date has passed.'; end if;
  update public.league_matches set status = 'walkover_claim', walkover_winner = case when side = 'a' then m.a_id else m.b_id end, reported_by = auth.uid(), reported_at = now() where id = p_match;
  perform public.log_event('league walkover claimed', p_match::text, '{}'::jsonb); return 'Walkover claimed. The league admin will check it.';
end $function$;
