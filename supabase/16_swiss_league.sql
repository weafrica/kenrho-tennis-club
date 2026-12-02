-- 16_swiss_league.sql
-- Swiss league format: columns, constraints and pairing functions.
-- This matches what is already live in the Supabase project, so it is safe to run again (idempotent).
-- Needs the earlier league files (can_manage_league, advance_league, league_walkover_sets, log_event, league_snapshots table).

alter table public.leagues
  add column if not exists swiss_rounds int,
  add column if not exists swiss_first_round text default 'seed',
  add column if not exists swiss_avoid_rematch boolean default true,
  add column if not exists allow_late_entry boolean default true;

alter table public.league_matches add column if not exists walkover_winner uuid;

alter table public.leagues drop constraint if exists leagues_format_check;
alter table public.leagues add constraint leagues_format_check
  check (format in ('single_round_robin','double_round_robin','knockout','swiss'));
alter table public.leagues drop constraint if exists leagues_swiss_first_round_check;
alter table public.leagues add constraint leagues_swiss_first_round_check check (swiss_first_round in ('seed','random'));
alter table public.leagues drop constraint if exists leagues_swiss_rounds_check;
alter table public.leagues add constraint leagues_swiss_rounds_check check (swiss_rounds between 1 and 40);

-- standings order used for pairing: wins, then game difference, then games for, then seed
create or replace function public.swiss_standing_order(p_league uuid)
returns table(pid uuid, wins integer, gf integer, ga integer, byes integer)
language sql stable security definer set search_path to 'public' as $$
  with p as (select id, seed, created_at from public.league_participants where league_id = p_league and not withdrawn),
  m as (select * from public.league_matches where league_id = p_league and status in ('confirmed','walkover')),
  res as (
    select a_id pid, case when b_id is null or a_sets > b_sets or (a_sets = b_sets and a_games > b_games) then 1 else 0 end win, coalesce(a_games,0) gf, coalesce(b_games,0) ga, (b_id is null)::int bye from m
    union all select b_id, case when b_sets > a_sets or (b_sets = a_sets and b_games > a_games) then 1 else 0 end, coalesce(b_games,0), coalesce(a_games,0), 0 from m where b_id is not null)
  select p.id, coalesce(sum(res.win),0)::int, coalesce(sum(res.gf),0)::int, coalesce(sum(res.ga),0)::int, coalesce(sum(res.bye),0)::int
  from p left join res on res.pid = p.id group by p.id, p.seed, p.created_at
  order by 2 desc, (coalesce(sum(res.gf),0) - coalesce(sum(res.ga),0)) desc, 3 desc, coalesce(p.seed, 999), p.created_at; $$;

-- backtracking pairer: top of the list plays the next player it has not met
create or replace function public.swiss_pairs(p_ids uuid[], p_played text[], p_avoid boolean)
returns uuid[] language plpgsql as $$
declare a uuid; rest uuid[]; i int; res uuid[]; n int := coalesce(array_length(p_ids,1),0); steps int;
begin
  if n = 0 then return '{}'::uuid[]; end if;
  steps := coalesce(nullif(current_setting('kr.swiss_steps', true), '')::int, 0) + 1; perform set_config('kr.swiss_steps', steps::text, true);
  if steps > 30000 then return null; end if;
  a := p_ids[1];
  for i in 2..n loop
    if p_avoid and ((a::text || '|' || p_ids[i]::text) = any(p_played) or (p_ids[i]::text || '|' || a::text) = any(p_played)) then continue; end if;
    rest := p_ids[2:i-1] || p_ids[i+1:n];
    res := public.swiss_pairs(rest, p_played, p_avoid);
    if res is not null then return array[a, p_ids[i]] || res; end if;
  end loop;
  return null;
end $$;

create or replace function public.swiss_pair_round(p_league uuid, p_round integer default null, p_method text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
declare l public.leagues; r int; ids uuid[]; bye uuid; played text[]; pairs uuid[]; i int; n int; half int; rematch boolean := false; v_cnt int := 0; any_res boolean; msg text;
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
  if not any_res then
    if coalesce(p_method, l.swiss_first_round) = 'random' then select array_agg(id order by random()) into ids from public.league_participants where league_id = p_league and not withdrawn;
    else select array_agg(id order by coalesce(seed, 999), created_at) into ids from public.league_participants where league_id = p_league and not withdrawn; end if;
  else
    select array_agg(pid order by ord) into ids from (select pid, row_number() over () ord from public.swiss_standing_order(p_league)) q;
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
  if not any_res and coalesce(p_method, l.swiss_first_round) = 'seed' then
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
  perform public.log_event('swiss round paired', l.name || ' round ' || r, jsonb_build_object('league', p_league, 'matches', v_cnt));
  msg := 'Round ' || r || ' paired: ' || v_cnt || ' match' || case when v_cnt = 1 then '' else 'es' end || case when bye is not null then ' and a bye' else '' end || '.';
  if rematch then msg := msg || ' Some players had to meet again because everyone else had already been played.'; end if;
  return msg;
end $$;

create or replace function public.swiss_delete_round(p_league uuid, p_round integer, p_force boolean default false)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  if exists (select 1 from public.league_matches where league_id = p_league and round = p_round and b_id is not null and status in ('confirmed','walkover')) and not p_force then
    raise exception 'Round % already has results. Tick "also delete the results" to remove it.', p_round; end if;
  perform public.league_take_snapshot(p_league, 'Before deleting round ' || p_round);
  delete from public.league_matches where league_id = p_league and round = p_round;
  update public.leagues set status = 'in_progress', finished_at = null where id = p_league and status = 'finished';
  perform public.log_event('swiss round deleted', p_league::text || ' round ' || p_round, '{}'::jsonb); return 'Round ' || p_round || ' deleted.';
end $$;

create or replace function public.swiss_redo_round(p_league uuid, p_round integer, p_force boolean default false, p_method text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  if exists (select 1 from public.league_matches where league_id = p_league and round > p_round) then raise exception 'You can only redo the latest round. Delete the later rounds first.'; end if;
  perform public.swiss_delete_round(p_league, p_round, p_force);
  return public.swiss_pair_round(p_league, p_round, p_method);
end $$;
