-- 26_tournament_managers_contacts_deadlines.sql
-- 1. Tournament managers: people (like Saul) who can manage EVERY league. The club admin or executive adds them by email.
-- 2. Private player contacts: phone numbers are kept locked away. A player only ever gets the number of their own opponent in a match they are in.
--    Players are linked to their member login (matching the phone number on their profile, or by hand), and only linked players and managers see the WhatsApp group link.
-- 3. Round deadlines: each round can have its own end date, used when the round is paired.
-- No phone numbers or email addresses are stored in this file. Safe to run again.

-- ---------- 1. tournament managers
create table if not exists public.tournament_managers (email text primary key, added_by uuid, created_at timestamptz not null default now());
alter table public.tournament_managers enable row level security;
drop policy if exists tm_read on public.tournament_managers;
create policy tm_read on public.tournament_managers for select to authenticated using (public.is_executive() or public.is_site_admin());

create or replace function public.is_tournament_manager() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.tournament_managers tm join public.profiles pr on lower(pr.email) = tm.email where pr.id = auth.uid() and pr.status = 'approved'); $$;

create or replace function public.can_manage_league(p_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.leagues l where l.id = p_id and (l.created_by = auth.uid() or public.is_executive() or public.is_site_admin() or public.is_tournament_manager()
    or exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.status = 'approved' and lower(pr.email) = 'saulestoo@gmail.com'))); $$;

create or replace function public.set_tournament_manager(p_email text, p_on boolean) returns text language plpgsql security definer set search_path to 'public' as $$
declare v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not (public.is_executive() or public.is_site_admin()) then raise exception 'Only the club admin or executive can change tournament managers.'; end if;
  if position('@' in v_email) = 0 then raise exception 'Enter a valid email address.'; end if;
  if p_on then insert into public.tournament_managers (email, added_by) values (v_email, auth.uid()) on conflict do nothing; perform public.log_event('tournament manager added', v_email, '{}'::jsonb); return v_email || ' can now manage every league.';
  else delete from public.tournament_managers where email = v_email; perform public.log_event('tournament manager removed', v_email, '{}'::jsonb); return v_email || ' no longer manages every league.'; end if;
end $$;

create or replace function public.list_tournament_managers() returns table(email text, full_name text, signed_in boolean) language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (public.is_executive() or public.is_site_admin()) then raise exception 'Not allowed.'; end if;
  return query select tm.email, (select pr.full_name::text from public.profiles pr where lower(pr.email) = tm.email limit 1), exists (select 1 from public.profiles pr where lower(pr.email) = tm.email) from public.tournament_managers tm order by tm.created_at;
end $$;

-- ---------- 2. private contacts
create or replace function public.norm_phone(p text) returns text language sql immutable as $$
  select case when d = '' or length(d) < 8 or length(d) > 15 then null
    when d like '00%' then substr(d, 3)
    when d like '0%' and length(d) = 10 then '27' || substr(d, 2)
    when length(d) = 9 then '27' || d
    else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x $$;

create table if not exists public.league_contacts (participant_id uuid primary key references public.league_participants(id) on delete cascade, league_id uuid not null references public.leagues(id) on delete cascade, phone text not null, updated_by uuid, updated_at timestamptz not null default now());
alter table public.league_contacts enable row level security;   -- no policies on purpose: only the functions below can read or write it
create table if not exists public.league_private (league_id uuid primary key references public.leagues(id) on delete cascade, group_link text);
alter table public.league_private enable row level security;    -- same: only the functions below

create or replace function public.league_set_contacts(p_league uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; pid uuid; ph text; nm text; saved int := 0; bad jsonb := '[]'::jsonb; cnt int;
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    nm := btrim(coalesce(r->>'name', '')); ph := public.norm_phone(r->>'phone'); pid := null;
    if nm = '' then continue; end if;
    select id into pid from public.league_participants where league_id = p_league and lower(name) = lower(nm) limit 1;
    if pid is null then
      select count(*) into cnt from public.league_participants where league_id = p_league and lower(name) like lower(nm) || '%';
      if cnt = 1 then select id into pid from public.league_participants where league_id = p_league and lower(name) like lower(nm) || '%'; end if;
    end if;
    if pid is null then bad := bad || to_jsonb(nm || ': no matching player'); continue; end if;
    if ph is null then bad := bad || to_jsonb(nm || ': that number does not look right'); continue; end if;
    insert into public.league_contacts (participant_id, league_id, phone, updated_by) values (pid, p_league, ph, auth.uid())
      on conflict (participant_id) do update set phone = excluded.phone, updated_by = auth.uid(), updated_at = now();
    saved := saved + 1;
  end loop;
  return jsonb_build_object('saved', saved, 'problems', bad);
end $$;

create or replace function public.league_contacts_admin(p_league uuid) returns table(participant_id uuid, name text, withdrawn boolean, phone text, linked boolean, linked_to text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  return query select p.id, p.name::text, p.withdrawn, c.phone, p.user_id is not null, (select pr.full_name::text from public.profiles pr where pr.id = p.user_id)
    from public.league_participants p left join public.league_contacts c on c.participant_id = p.id where p.league_id = p_league order by p.withdrawn, p.seed, p.name;
end $$;

create or replace function public._league_link_by_phone(p_league uuid, p_profile uuid default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare n int := 0; r record;
begin
  for r in
    select c.participant_id, pr.id as profile_id from public.league_contacts c
      join public.league_participants lp on lp.id = c.participant_id and lp.league_id = p_league and lp.user_id is null
      join public.profiles pr on pr.status = 'approved' and public.norm_phone(pr.phone) = c.phone and (p_profile is null or pr.id = p_profile)
     where (select count(*) from public.profiles p2 where p2.status = 'approved' and public.norm_phone(p2.phone) = c.phone) = 1
       and not exists (select 1 from public.league_participants x where x.league_id = p_league and x.user_id = pr.id)
  loop update public.league_participants set user_id = r.profile_id where id = r.participant_id and user_id is null; n := n + 1; end loop;
  return n;
end $$;
revoke all on function public._league_link_by_phone(uuid, uuid) from public, anon, authenticated;

create or replace function public.league_link_by_phone(p_league uuid) returns text language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  n := public._league_link_by_phone(p_league, null);
  return n || ' player' || case when n = 1 then '' else 's' end || ' linked to a member account by phone number.';
end $$;

create or replace function public.league_claim_my_player(p_league uuid) returns int language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then return 0; end if;
  return public._league_link_by_phone(p_league, auth.uid());
end $$;

create or replace function public.league_member_search(p_q text) returns table(id uuid, full_name text, phone_hint text) language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  if not exists (select 1 from public.leagues l where public.can_manage_league(l.id)) then raise exception 'Not allowed.'; end if;
  return query select pr.id, pr.full_name::text, case when public.norm_phone(pr.phone) is null then null else '…' || right(public.norm_phone(pr.phone), 3) end
    from public.profiles pr where pr.status = 'approved' and pr.full_name ilike '%' || btrim(p_q) || '%' order by pr.full_name limit 8;
end $$;

create or replace function public.league_link_player(p_participant uuid, p_profile uuid) returns text language plpgsql security definer set search_path to 'public' as $$
declare lp public.league_participants;
begin
  select * into lp from public.league_participants where id = p_participant;
  if not found then raise exception 'Player not found.'; end if;
  if not public.can_manage_league(lp.league_id) then raise exception 'Not allowed.'; end if;
  if p_profile is null then update public.league_participants set user_id = null where id = p_participant; return lp.name || ' is no longer linked to an account.'; end if;
  if not exists (select 1 from public.profiles where id = p_profile and status = 'approved') then raise exception 'That member is not approved.'; end if;
  if exists (select 1 from public.league_participants x where x.league_id = lp.league_id and x.user_id = p_profile and x.id <> p_participant) then raise exception 'That member is already linked to another player in this league.'; end if;
  update public.league_participants set user_id = p_profile where id = p_participant;
  perform public.log_event('league player linked', lp.name, jsonb_build_object('league', lp.league_id));
  return lp.name || ' is now linked to that member.';
end $$;

-- A player gets ONLY the contact of their own opponent, for matches they are in that are still to be played.
create or replace function public.league_my_contacts(p_league uuid) returns table(match_id uuid, opponent_name text, phone text) language sql stable security definer set search_path to 'public' as $$
  select m.id, (case when m.a_id = me.id then pb.name else pa.name end)::text, c.phone
  from public.league_participants me
  join public.league_matches m on (m.a_id = me.id or m.b_id = me.id) and m.b_id is not null and m.status in ('scheduled','disputed','reported')
  join public.league_participants pa on pa.id = m.a_id join public.league_participants pb on pb.id = m.b_id
  left join public.league_contacts c on c.participant_id = case when m.a_id = me.id then m.b_id else m.a_id end
  where me.league_id = p_league and me.user_id = auth.uid() and auth.uid() is not null and not me.withdrawn $$;

create or replace function public.league_set_group_link(p_league uuid, p_link text) returns text language plpgsql security definer set search_path to 'public' as $$
declare v text := btrim(coalesce(p_link, ''));
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  if v <> '' and v !~* '^https://(chat\.whatsapp\.com|whatsapp\.com/channel|wa\.me)/' then raise exception 'That is not a WhatsApp group invite link. It should start with https://chat.whatsapp.com/'; end if;
  insert into public.league_private (league_id, group_link) values (p_league, nullif(v, '')) on conflict (league_id) do update set group_link = nullif(v, '');
  return case when v = '' then 'Group link removed.' else 'Group link saved. Only linked players and managers can see it.' end;
end $$;

create or replace function public.league_group_link(p_league uuid) returns text language sql stable security definer set search_path to 'public' as $$
  select lp.group_link from public.league_private lp where lp.league_id = p_league and auth.uid() is not null
    and (public.can_manage_league(p_league) or exists (select 1 from public.league_participants p where p.league_id = p_league and p.user_id = auth.uid() and not p.withdrawn)) $$;

do $$ declare f text; begin
  foreach f in array array['league_set_contacts(uuid,jsonb)','league_contacts_admin(uuid)','league_link_by_phone(uuid)','league_claim_my_player(uuid)','league_member_search(text)','league_link_player(uuid,uuid)','league_my_contacts(uuid)','league_set_group_link(uuid,text)','league_group_link(uuid)','set_tournament_manager(text,boolean)','list_tournament_managers()','is_tournament_manager()'] loop
    execute format('revoke execute on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop; end $$;

-- ---------- 3. round deadlines
alter table public.leagues add column if not exists round_deadlines jsonb not null default '{}'::jsonb;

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
      select pid into bye from (select pid, row_number() over () ord, byes from public.swiss_standing_order(p_league)) q where byes = (select min(x.byes) from public.swiss_standing_order(p_league) x) order by ord desc limit 1;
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
    insert into public.league_matches (league_id, stage, round, a_id, b_id, due_at) values (p_league, 'swiss', r, pairs[i], pairs[i+1], coalesce(nullif(l.round_deadlines ->> r::text, '')::timestamptz, l.starts_at + ((r - 1) * make_interval(hours => l.round_hours)))); v_cnt := v_cnt + 1; i := i + 2; end loop;
  if bye is not null then insert into public.league_matches (league_id, stage, round, a_id, b_id, status, sets, court) values (p_league, 'swiss', r, bye, null, 'confirmed', public.league_walkover_sets(p_league, true), 'BYE'); end if;
  update public.leagues set status = 'in_progress', swiss_rounds = case when swiss_rounds is not null and r > swiss_rounds then r else swiss_rounds end where id = p_league;
  perform public.log_event('swiss round paired', l.name || ' round ' || r, jsonb_build_object('league', p_league, 'matches', v_cnt, 'method', meth));
  msg := 'Round ' || r || ' paired (' || case meth when 'random' then 'random' when 'last_round' then 'last round''s winners together' when 'seed' then 'by seeding' else 'strongest v strongest' end || '): ' || v_cnt || ' match' || case when v_cnt = 1 then '' else 'es' end || case when bye is not null then ' and a bye' else '' end || '.';
  if rematch then msg := msg || ' Some players had to meet again because everyone else had already been played.'; end if;
  return msg;
end $$;
