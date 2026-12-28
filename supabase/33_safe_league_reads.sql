-- 33_safe_league_reads.sql  (database lock, part 1 of 2)
-- Read functions that apply the league privacy switches inside the database. Adds functions only:
-- no table, policy or data is changed. Part 2 closes the tables once the live site uses these. Safe to run again.

create or replace function public.league_access(p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when not exists (select 1 from leagues l where l.id = p_league and (l.approval = 'approved' or l.created_by = auth.uid() or is_executive() or is_site_admin())) then 'none'
    when can_manage_league(p_league) then 'manager'
    when exists (select 1 from league_participants p where p.league_id = p_league and p.user_id = auth.uid()) then 'player'
    else 'public' end;
$$;

create or replace function public.site_leagues() returns setof public.leagues
language sql stable security definer set search_path = public as $$
  select (case
    -- locked tournament, outsider: only what the card and the locked page need
    when l.players_only and a.acc = 'public' then jsonb_populate_record(null::leagues, jsonb_build_object(
      'id', l.id, 'kind', l.kind, 'format', l.format, 'participant_type', l.participant_type, 'approval', l.approval,
      'status', l.status, 'image_url', l.image_url, 'players_only', true, 'created_at', l.created_at))
    else jsonb_populate_record(l,
      (case when l.show_rules is false and not is_developer() then jsonb_build_object('rules', null) else '{}'::jsonb end)
      || (case when l.players_only_details and a.acc = 'public' then jsonb_build_object('round_deadlines',
            coalesce(l.round_deadlines, '{}'::jsonb) || coalesce((select jsonb_object_agg(d.round::text, d.due)
              from (select m.round, max(m.due_at) as due from league_matches m where m.league_id = l.id and m.due_at is not null group by m.round) d), '{}'::jsonb))
          else '{}'::jsonb end))
    end).*
  from leagues l cross join lateral (select league_access(l.id) as acc) a
  where a.acc <> 'none'
  order by l.created_at desc;
$$;

create or replace function public.site_participants(p_leagues uuid[]) returns setof public.league_participants
language sql stable security definer set search_path = public as $$
  select (jsonb_populate_record(p, case when a.acc = 'manager' or p.user_id = auth.uid() then '{}'::jsonb else jsonb_build_object('user_id', null) end)).*
  from leagues l
  cross join lateral (select league_access(l.id) as acc) a
  join league_participants p on p.league_id = l.id
  where l.id = any(p_leagues) and a.acc <> 'none' and not (l.players_only and a.acc = 'public')
  order by p.seed;
$$;

-- When scores are masked a match only says who won (1-0, 0-1 or 0-0).
create or replace function public.site_matches(p_leagues uuid[]) returns setof public.league_matches
language sql stable security definer set search_path = public as $$
  select (jsonb_populate_record(m,
      (case when x.masked then jsonb_build_object(
          'a_score', null, 'b_score', null,
          'a_games', case when m.a_games is null then null when w.side = 'a' then 1 else 0 end,
          'b_games', case when m.b_games is null then null when w.side = 'b' then 1 else 0 end,
          'a_sets', case when m.a_sets is null then null when w.side = 'a' then 1 else 0 end,
          'b_sets', case when m.b_sets is null then null when w.side = 'b' then 1 else 0 end,
          'sets', case when m.status in ('confirmed', 'walkover', 'reported') then '[{"hidden":true}]'::jsonb else '[]'::jsonb end,
          'proof_path', null) else '{}'::jsonb end)
      || (case when x.outsider then jsonb_build_object('due_at', null, 'court', null, 'notes', null, 'dispute_note', null,
          'reported_by', null, 'reported_at', null, 'confirmed_by', null, 'updated_by', null, 'played_on', null) else '{}'::jsonb end))).*
  from leagues l
  cross join lateral (select league_access(l.id) as acc) a
  join league_matches m on m.league_id = l.id
  cross join lateral (select coalesce(l.players_only_details, false) and a.acc = 'public' as outsider,
      (l.hide_scores and not is_developer()) or (coalesce(l.players_only_details, false) and a.acc = 'public') as masked) x
  cross join lateral (select case
      when m.b_id is null then 'a'
      when l.match_format <> 'fixed_games' and m.a_sets <> m.b_sets then case when m.a_sets > m.b_sets then 'a' else 'b' end
      when m.a_games > m.b_games then 'a' when m.b_games > m.a_games then 'b' end as side) w
  where l.id = any(p_leagues) and a.acc <> 'none' and not (l.players_only and a.acc = 'public')
    and (not x.outsider or m.status in ('confirmed', 'walkover'))
  order by m.round, m.due_at nulls last, m.id;
$$;

-- Tie-break order (never the totals), so the table still ranks correctly when scores are masked.
create or replace function public.site_tie_order(p_league uuid)
returns table (participant_id uuid, main_rank int, tie_rank int)
language sql stable security definer set search_path = public as $$
  with l as (select * from leagues where id = p_league and league_access(id) <> 'none' and not (players_only and league_access(id) = 'public')),
  r as (
    select m.a_id as pid, m.a_games as gw, m.b_games as gl, m.a_sets as sw, m.b_sets as sl
      from league_matches m, l where m.league_id = l.id and m.b_id is not null and m.status in ('confirmed','walkover') and m.a_games is not null and not coalesce(m.no_score, false)
    union all
    select m.b_id, m.b_games, m.a_games, m.b_sets, m.a_sets
      from league_matches m, l where m.league_id = l.id and m.b_id is not null and m.status in ('confirmed','walkover') and m.a_games is not null and not coalesce(m.no_score, false)
    union all
    select m.a_id, coalesce(m.a_games,0), coalesce(m.b_games,0), coalesce(m.a_sets,0), coalesce(m.b_sets,0)
      from league_matches m, l where m.league_id = l.id and l.format = 'swiss' and m.b_id is null and m.status = 'confirmed'),
  t as (
    select p.id, coalesce(sum(r.gw),0) gw, coalesce(sum(r.gw),0) - coalesce(sum(r.gl),0) gd,
           coalesce(sum(r.sw),0) sw, coalesce(sum(r.sw),0) - coalesce(sum(r.sl),0) sd,
           bool_or(l.rank_by = 'sets' and l.match_format <> 'fixed_games') as by_sets
    from l join league_participants p on p.league_id = l.id left join r on r.pid = p.id group by p.id)
  select id,
    (dense_rank() over (order by case when by_sets then sw else gw end desc))::int,
    (dense_rank() over (order by case when by_sets then sd else gd end desc, case when by_sets then gd else sd end desc, case when by_sets then gw else 0 end desc))::int
  from t;
$$;

grant execute on function public.league_access(uuid), public.site_leagues(), public.site_participants(uuid[]),
  public.site_matches(uuid[]), public.site_tie_order(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
