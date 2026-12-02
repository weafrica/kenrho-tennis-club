-- 17_swiss_pairing_options.sql
-- Lets the organizer choose how each Swiss round is paired:
--   standings  : strongest v strongest (most wins, then game difference)
--   last_round : winners of the previous round are paired with each other, then the rest, each group by standings
--   random     : random pairing (still avoids rematches when that setting is on)
-- Round 1 still uses seeding or a random draw (swiss_first_round). Safe to run again.

alter table public.leagues add column if not exists swiss_pairing text default 'standings';
alter table public.leagues drop constraint if exists leagues_swiss_pairing_check;
alter table public.leagues add constraint leagues_swiss_pairing_check check (swiss_pairing in ('standings','last_round','random'));

create or replace function public.swiss_pair_round(p_league uuid, p_round integer default null, p_method text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
declare l public.leagues; r int; ids uuid[]; bye uuid; played text[]; pairs uuid[]; i int; n int; half int; rematch boolean := false; v_cnt int := 0; any_res boolean; msg text; meth text; prev int; winners uuid[] := '{}';
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  select * into l from public.leagues where id = p_league;
  if l.format <> 'swiss' then raise exception 'This is not a Swiss league.'; end if;
  if l.approval <> 'approved' then raise exception 'An official league has to be approved first.'; end if;
  r := coalesce(p_round, coalesce((select max(round) from public.league_matches where league_id = p_league), 0) + 1);
  if exists (select 1 from public.league_matches where league_id = p_league and round = r) then raise exception 'Round % already has fixtures. Use "Redo round" to pair it again.', r; end if;
  select count(*) into n from public.league_participants where league_id = p_league and not withdrawn;
  if n < 2 then raise exception 'Add at least two players or pairs first.'; end if;
  perform public.league_take_snapshot(p_league, 'Before pairing round ' || r);
  select exists (select 1 from public.league_matches where league_id = p_league and status in ('confirmed','walkover')) into any_res;
  meth := case when not any_res then coalesce(nullif(p_method,''), l.swiss_first_round) else coalesce(nullif(p_method,''), l.swiss_pairing, 'standings') end;
  if not any_res then
    if meth = 'random' then select array_agg(id order by random()) into ids from public.league_participants where league_id = p_league and not withdrawn;
    else select array_agg(id order by coalesce(seed, 999), created_at) into ids from public.league_participants where league_id = p_league and not withdrawn; end if;
  elsif meth = 'random' then
    select array_agg(id order by random()) into ids from public.league_participants where league_id = p_league and not withdrawn;
  else
    if meth = 'last_round' then
      select max(round) into prev from public.league_matches where league_id = p_league and round < r and status in ('confirmed','walkover');
      select coalesce(array_agg(w), '{}') into winners from (
        select case when b_id is null or a_sets > b_sets or (a_sets = b_sets and a_games > b_games) then a_id else b_id end w
        from public.league_matches where league_id = p_league and round = prev and status in ('confirmed','walkover')) q;
    end if;
    select array_agg(pid order by (pid = any(winners)) desc, ord) into ids from (select pid, row_number() over () ord from public.swiss_standing_order(p_league)) q;
  end if;
  if n % 2 = 1 then
    if any_res then
      select pid into bye from (select pid, row_number() over () ord, byes from public.swiss_standing_order(p_league)) q where byes = 0 order by ord desc limit 1;
    end if;
    if bye is null then bye := ids[n]; end if;
    ids := array_remove(ids, bye);
  end if;
  select coalesce(array_agg(a_id::text || '|' || b_id::text), '{}') into played from public.league_matches where league_id = p_league and b_id is not null and status <> 'void';
  perform set_config('kr.swiss_steps', '0', true);
  if not any_res and meth = 'seed' then
    half := array_length(ids, 1) / 2; pairs := '{}'::uuid[];
    for i in 1..half loop pairs := pairs || array[ids[i], ids[half + i]]; end loop;
  else
    pairs := public.swiss_pairs(ids, played, l.swiss_avoid_rematch);
    if pairs is null then rematch := true; perform set_config('kr.swiss_steps', '0', true); pairs := public.swiss_pairs(ids, played, false); end if;
  end if;
  if pairs is null then raise exception 'Could not make pairings. Add the fixtures by hand.'; end if;
  i := 1; while i < array_length(pairs, 1) loop
    insert into public.league_matches (league_id, stage, round, a_id, b_id, due_at) values (p_league, 'swiss', r, pairs[i], pairs[i+1], l.starts_at + ((r - 1) * make_interval(hours => l.round_hours))); v_cnt := v_cnt + 1; i := i + 2; end loop;
  if bye is not null then insert into public.league_matches (league_id, stage, round, a_id, b_id, status, sets, court) values (p_league, 'swiss', r, bye, null, 'confirmed', public.league_walkover_sets(p_league, true), 'BYE'); end if;
  update public.leagues set status = 'in_progress', swiss_rounds = case when swiss_rounds is not null and r > swiss_rounds then r else swiss_rounds end where id = p_league;
  perform public.log_event('swiss round paired', l.name || ' round ' || r, jsonb_build_object('league', p_league, 'matches', v_cnt, 'method', meth));
  msg := 'Round ' || r || ' paired (' || case meth when 'random' then 'random' when 'last_round' then 'last round''s winners together' when 'seed' then 'by seeding' else 'strongest v strongest' end || '): ' || v_cnt || ' match' || case when v_cnt = 1 then '' else 'es' end || case when bye is not null then ' and a bye' else '' end || '.';
  if rematch then msg := msg || ' Some players had to meet again because everyone else had already been played.'; end if;
  return msg;
end $$;
