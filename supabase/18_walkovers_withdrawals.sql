-- 18_walkovers_withdrawals.sql
-- Walkovers, byes, withdrawing players without losing their records, and resetting a match. Safe to run again.

-- FIX: approving a walkover that a player claimed failed with 'column reference "sets" is ambiguous'.
create or replace function public.resolve_league_walkover(p_match uuid, p_approve boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare m public.league_matches; l public.leagues;
begin
  select * into m from public.league_matches where id = p_match;
  if not public.can_manage_league(m.league_id) then raise exception 'Not allowed.'; end if;
  select * into l from public.leagues where id = m.league_id;
  if not p_approve then update public.league_matches set status = 'scheduled', walkover_winner = null where id = p_match; return; end if;
  update public.league_matches set status = 'walkover', sets = public.league_walkover_sets(m.league_id, m.walkover_winner = m.a_id), confirmed_by = auth.uid(), confirmed_at = now() where id = p_match;
  perform public.advance_league(l.id); perform public.log_event('league walkover approved', l.name, jsonb_build_object('match', p_match));
end $$;

-- Put a match back to "not played yet" (clears score, walkover, claim and dispute). A restore point is saved first.
create or replace function public.league_reset_match(p_match uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare m public.league_matches;
begin
  select * into m from public.league_matches where id = p_match;
  if not found then raise exception 'Match not found.'; end if;
  if not public.can_manage_league(m.league_id) then raise exception 'Not allowed.'; end if;
  if m.b_id is null then raise exception 'That is a bye. Use Remove to take it away.'; end if;
  perform public.league_take_snapshot(m.league_id, 'Before resetting a match');
  update public.league_matches set status = 'scheduled', sets = '[]'::jsonb, a_games = null, b_games = null, a_sets = 0, b_sets = 0, walkover_winner = null,
    reported_by = null, reported_at = null, confirmed_by = null, confirmed_at = null, dispute_note = null, proof_path = null, updated_by = auth.uid(), updated_at = now() where id = p_match;
  update public.leagues set status = 'in_progress', finished_at = null where id = m.league_id and status = 'finished';
  perform public.log_event('league match reset', p_match::text, '{}'::jsonb);
  return 'Match reset. It can be played again.';
end $$;

-- Withdraw a player or pair. Their played matches stay in the records. Unplayed matches either go to the opponent as walkover wins or are cancelled.
create or replace function public.league_withdraw_player(p_participant uuid, p_open text default 'walkover')
returns text language plpgsql security definer set search_path to 'public' as $$
declare pt public.league_participants; m record; n int := 0;
begin
  select * into pt from public.league_participants where id = p_participant;
  if not found then raise exception 'Player not found.'; end if;
  if not public.can_manage_league(pt.league_id) then raise exception 'Not allowed.'; end if;
  if p_open not in ('walkover','void') then raise exception 'Choose walkover wins or cancel the matches.'; end if;
  perform public.league_take_snapshot(pt.league_id, 'Before withdrawing ' || pt.name);
  for m in select * from public.league_matches where league_id = pt.league_id and b_id is not null and (a_id = p_participant or b_id = p_participant) and status in ('scheduled','disputed','reported','walkover_claim') loop
    n := n + 1;
    if p_open = 'walkover' then perform public.league_set_walkover(m.id, case when m.a_id = p_participant then m.b_id else m.a_id end);
    else perform public.league_void_match(m.id); end if;
  end loop;
  update public.league_participants set withdrawn = true where id = p_participant;
  perform public.log_event('league player withdrawn', pt.name, jsonb_build_object('league', pt.league_id, 'open_matches', n, 'handled_as', p_open));
  return pt.name || ' withdrawn. Their results stay on record.' || case when n > 0 then ' ' || n || ' unplayed match' || case when n = 1 then '' else 'es' end || case when p_open = 'walkover' then ' went to the opponent as walkover wins.' else ' cancelled.' end else '' end;
end $$;

-- Bring a withdrawn player back with all their past results.
create or replace function public.league_reinstate_player(p_participant uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare pt public.league_participants;
begin
  select * into pt from public.league_participants where id = p_participant;
  if not found then raise exception 'Player not found.'; end if;
  if not public.can_manage_league(pt.league_id) then raise exception 'Not allowed.'; end if;
  update public.league_participants set withdrawn = false where id = p_participant;
  perform public.log_event('league player reinstated', pt.name, jsonb_build_object('league', pt.league_id));
  return pt.name || ' is back in, with their past results. They will be paired from the next round.';
end $$;
