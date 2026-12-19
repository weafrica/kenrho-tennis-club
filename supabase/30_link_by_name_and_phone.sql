-- 30_link_by_name_and_phone.sql
-- Linking league players to member accounts:
--  * automatic: only when BOTH the name and the phone number match
--  * a phone number that matches but a name that does not is shown to the organizers as a "possible match" to confirm
--  * organizers can link by typing a phone number, and players can link themselves by typing the number they gave the organizers
-- Phone numbers stay private. Safe to run again.

create or replace function public.names_match(p_a text, p_b text) returns boolean language sql immutable as $$
  with ta as (select unnest(regexp_split_to_array(lower(regexp_replace(coalesce(p_a, ''), '[^[:alpha:][:space:]]', ' ', 'g')), '\s+')) t),
       tb as (select unnest(regexp_split_to_array(lower(regexp_replace(coalesce(p_b, ''), '[^[:alpha:][:space:]]', ' ', 'g')), '\s+')) t)
  select exists (select 1 from ta, tb where length(ta.t) >= 3 and length(tb.t) >= 3 and (ta.t = tb.t or ta.t like tb.t || '%' or tb.t like ta.t || '%')) $$;

create or replace function public._league_link_by_phone(p_league uuid, p_profile uuid default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare n int := 0; r record;
begin
  for r in
    select c.participant_id, pr.id as profile_id from public.league_contacts c
      join public.league_participants lp on lp.id = c.participant_id and lp.league_id = p_league and lp.user_id is null
      join public.profiles pr on pr.status = 'approved' and public.norm_phone(pr.phone) = c.phone and public.names_match(lp.name, pr.full_name) and (p_profile is null or pr.id = p_profile)
     where (select count(*) from public.profiles p2 where p2.status = 'approved' and public.norm_phone(p2.phone) = c.phone) = 1
       and not exists (select 1 from public.league_participants x where x.league_id = p_league and x.user_id = pr.id)
  loop update public.league_participants set user_id = r.profile_id where id = r.participant_id and user_id is null; n := n + 1; end loop;
  return n;
end $$;
revoke all on function public._league_link_by_phone(uuid, uuid) from public, anon, authenticated;

create or replace function public.league_link_by_phone(p_league uuid) returns text language plpgsql security definer set search_path to 'public' as $$
declare n int; sug int;
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  n := public._league_link_by_phone(p_league, null);
  select count(*) into sug from public.league_contacts c join public.league_participants lp on lp.id = c.participant_id and lp.league_id = p_league and lp.user_id is null
    join public.profiles pr on pr.status = 'approved' and public.norm_phone(pr.phone) = c.phone;
  return n || ' player' || case when n = 1 then '' else 's' end || ' linked (name and phone number both match).' || case when sug > 0 then ' ' || sug || ' more ha' || case when sug = 1 then 's' else 've' end || ' the same number as a member but a different name. Check the list and confirm them.' else '' end;
end $$;

-- A player links themselves: the number must be one the organizers saved for a player whose name matches the player's own profile name.
create or replace function public.league_claim_by_phone(p_league uuid, p_phone text) returns text language plpgsql security definer set search_path to 'public' as $$
declare me public.profiles; n text := public.norm_phone(p_phone); pid uuid; cnt int; pname text;
begin
  select * into me from public.profiles where id = auth.uid() and status = 'approved';
  if me.id is null then raise exception 'Sign in with an approved member account first.'; end if;
  if exists (select 1 from public.league_participants where league_id = p_league and user_id = me.id) then return 'You are already linked.'; end if;
  if n is null then raise exception 'That number does not look right.'; end if;
  select count(*), min(lp.id::text)::uuid, min(lp.name) into cnt, pid, pname from public.league_contacts c join public.league_participants lp on lp.id = c.participant_id and lp.league_id = p_league and lp.user_id is null
    where c.phone = n and public.names_match(lp.name, me.full_name);
  if cnt <> 1 then raise exception 'We could not match that number to your name. Ask the organizer to link you.'; end if;
  update public.league_participants set user_id = me.id where id = pid and user_id is null;
  perform public.log_event('league player linked', pname, jsonb_build_object('league', p_league, 'by', 'phone number'));
  return 'Linked. You are ' || pname || ' in this league.';
end $$;

-- Organizers link a player to the member who has this phone number.
create or replace function public.league_link_by_phone_number(p_participant uuid, p_phone text) returns text language plpgsql security definer set search_path to 'public' as $$
declare lp public.league_participants; n text := public.norm_phone(p_phone); cnt int; prof uuid; pname text;
begin
  select * into lp from public.league_participants where id = p_participant;
  if not found then raise exception 'Player not found.'; end if;
  if not public.can_manage_league(lp.league_id) then raise exception 'Not allowed.'; end if;
  if n is null then raise exception 'That number does not look right.'; end if;
  select count(*), min(id::text)::uuid, min(full_name) into cnt, prof, pname from public.profiles where status = 'approved' and public.norm_phone(phone) = n;
  if cnt = 0 then raise exception 'No approved member has that phone number on their profile.'; end if;
  if cnt > 1 then raise exception 'More than one member has that number. Link by name instead.'; end if;
  if exists (select 1 from public.league_participants x where x.league_id = lp.league_id and x.user_id = prof and x.id <> p_participant) then raise exception 'That member is already linked to another player in this league.'; end if;
  update public.league_participants set user_id = prof where id = p_participant;
  perform public.log_event('league player linked', lp.name, jsonb_build_object('league', lp.league_id, 'by', 'phone number'));
  return lp.name || ' is now linked to ' || coalesce(pname, 'that member') || '.';
end $$;

-- The organizers' contact list now also shows a possible match (same number, different name).
drop function if exists public.league_contacts_admin(uuid);
create or replace function public.league_contacts_admin(p_league uuid) returns table(participant_id uuid, name text, withdrawn boolean, phone text, linked boolean, linked_to text, suggested_id uuid, suggested_name text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_league(p_league) then raise exception 'Not allowed.'; end if;
  return query select p.id, p.name::text, p.withdrawn, c.phone, p.user_id is not null, (select pr.full_name::text from public.profiles pr where pr.id = p.user_id),
      sug.id, sug.full_name::text
    from public.league_participants p left join public.league_contacts c on c.participant_id = p.id
    left join lateral (select pr.id, pr.full_name from public.profiles pr where p.user_id is null and c.phone is not null and pr.status = 'approved' and public.norm_phone(pr.phone) = c.phone limit 1) sug on true
    where p.league_id = p_league order by p.withdrawn, p.seed, p.name;
end $$;

do $$ declare f text; begin
  foreach f in array array['league_claim_by_phone(uuid,text)','league_link_by_phone_number(uuid,text)','league_contacts_admin(uuid)','league_link_by_phone(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop; end $$;
