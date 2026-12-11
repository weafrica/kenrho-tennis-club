-- 23_calendar_year_seasons.sql
-- Membership / tennis seasons now run on the CALENDAR YEAR and open by themselves on 1 January (first change: 1 January 2027).
-- The club's FINANCIAL year (Accounts) stays 1 July - 30 June and no longer reads the seasons table.
-- Removed: starting a season by hand, and opening a season when a new treasurer is appointed.
-- Safe to run again.

-- 1. The season open now ran 1 Jul 2026 - 30 Jun 2027. It now ends at the new year and is called "2026".
update public.seasons set ends_on = date '2026-12-31', label = '2026'
  where label = '2026-2027' and starts_on = date '2026-07-01' and is_default;

-- 2. First automatic change: 1 January 2027 (the daily job "kr-season-rollover" runs at 00:10 South African time).
update public.integrations set value = '2027-01-01' where key = 'season_auto_from';
insert into public.integrations (key, value) select 'season_auto_from', '2027-01-01' where not exists (select 1 from public.integrations where key = 'season_auto_from');

-- 3. A new season is the calendar year that follows the current one: 1 January to 31 December, labelled with the year.
create or replace function public.create_next_season(p_by uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare cur public.seasons; v_start date; v_end date; v_label text; v_new uuid;
begin
  select * into cur from public.seasons where is_default limit 1;
  if cur.id is null then return null; end if;
  v_start := cur.ends_on + 1; v_end := make_date(extract(year from v_start)::int, 12, 31);
  v_label := to_char(v_start,'YYYY');
  select id into v_new from public.seasons where label = v_label;
  if v_new is not null then return v_new; end if;
  update public.seasons set status = 'closed', is_default = false where id = cur.id;
  insert into public.seasons (label, starts_on, ends_on, status, is_default, carried_from, created_by)
    values (v_label, v_start, v_end, 'open', true, cur.id, p_by) returning id into v_new;
  -- everyone on last season's register moves across; unpaid balances (or credits) are brought forward
  insert into public.treasurer_standing (source_key, member_no, full_name, membership_type_code, email, alt_email, phone, expected_amount, paid_amount, treasurer_note, social_media, applied_profile_id, season_id)
    select 'season:' || v_new || ':' || s.id, s.member_no, s.full_name, s.membership_type_code, s.email, s.alt_email, s.phone,
           coalesce((select t.fee from public.membership_types t where t.code = s.membership_type_code), s.expected_amount) + (s.expected_amount - s.paid_amount),
           0, case when s.expected_amount - s.paid_amount <> 0 then 'Includes R' || (s.expected_amount - s.paid_amount) || ' brought forward from ' || cur.label end,
           s.social_media, s.applied_profile_id, v_new
    from public.treasurer_standing s where s.season_id = cur.id;
  insert into public.family_members (standing_id, profile_id, added_by)
    select n.id, fm.profile_id, fm.added_by from public.family_members fm
    join public.treasurer_standing n on n.source_key = 'season:' || v_new || ':' || fm.standing_id on conflict do nothing;
  return v_new;
end $$;

-- 4. The daily job opens the next season on 1 January (never before the date in integrations.season_auto_from).
create or replace function public.auto_season_rollover()
returns text language plpgsql security definer set search_path to 'public' as $$
declare cur public.seasons; v_today date := (now() at time zone 'Africa/Johannesburg')::date; v_from date; n int := 0;
begin
  select coalesce(nullif(value,'')::date, date '2027-01-01') into v_from from public.integrations where key = 'season_auto_from';
  loop
    select * into cur from public.seasons where is_default limit 1;
    exit when cur.id is null or v_today <= cur.ends_on or v_today < v_from or n >= 3;
    perform public.create_next_season(null); n := n + 1;
  end loop;
  return n || ' season(s) opened';
end $$;

-- 5. Appointing a treasurer no longer opens a season (the rest of the function is unchanged).
create or replace function public.appoint_officer(p_email text, p_role text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_old text; v_me text; v_msg text := ''; r record; v_found boolean;
        v_club boolean := public.is_club_account(); v_exec boolean := public.is_executive();
begin
  if not (v_club or v_exec) then raise exception 'Only the executive can change who holds a role.'; end if;
  if v_email = '' or position('@' in v_email) = 0 then raise exception 'Enter a valid email address.'; end if;
  if p_role not in ('treasurer','secretary','chairman','committee','coach','admin','member') then raise exception 'Unknown role.'; end if;
  if v_email = 'kenrhoparktennisclub@gmail.com' then raise exception 'The club account cannot be changed.'; end if;
  select role into v_old from public.profiles where lower(email) = v_email; v_found := found;
  if v_old is null then select role into v_old from public.staff_roles where lower(email) = v_email; end if;
  select email into v_me from public.profiles where id = auth.uid();
  if v_club and not v_exec then
    if p_role not in ('treasurer','secretary','chairman') then raise exception 'The club account only appoints the executive (chairman, secretary, treasurer). The executive adds and removes everyone else.'; end if;
  else
    if p_role in ('treasurer','secretary','chairman') then raise exception 'Only the club account appoints the executive.'; end if;
    if v_old in ('treasurer','secretary','chairman') then raise exception 'Executive members can only be replaced when the club account appoints someone new.'; end if;
    if v_email = lower(coalesce(v_me,'')) then raise exception 'You cannot change your own role.'; end if;
  end if;
  if p_role in ('treasurer','secretary','chairman') then
    for r in select distinct lower(email) as email from (select email from public.staff_roles where role = p_role union select email from public.profiles where role = p_role) x where lower(email) <> v_email loop
      delete from public.staff_roles where lower(email) = r.email; insert into public.staff_roles (email, role) values (r.email, 'committee');
      update public.profiles set role = 'committee' where lower(email) = r.email and role = p_role;
      insert into public.role_appointments (target_email, old_role, new_role, appointed_by, appointed_by_email) values (r.email, p_role, 'committee', auth.uid(), v_me);
      v_msg := v_msg || r.email || ' moved to committee. ';
    end loop;
  end if;
  delete from public.staff_roles where lower(email) = v_email;
  if p_role = 'member' then update public.profiles set role = 'member' where lower(email) = v_email;
  else
    insert into public.staff_roles (email, role) values (v_email, p_role);
    update public.profiles set role = p_role, status = case when status = 'pending' then 'approved' else status end where lower(email) = v_email;
  end if;
  insert into public.role_appointments (target_email, old_role, new_role, appointed_by, appointed_by_email) values (v_email, v_old, p_role, auth.uid(), v_me);
  perform public.log_event(case when p_role = 'member' then 'removed from role' else 'appointed' end, v_email || ' → ' || p_role, jsonb_build_object('previous_role', v_old, 'new_role', p_role));
  return case when p_role = 'member' then v_email || ' no longer holds a role. ' else v_email || ' is now ' || p_role || '. ' end || v_msg
    || case when not v_found and p_role <> 'member' then 'They get the role the first time they sign in.' else '' end;
end $$;

-- 6. No more starting a season by hand.
drop function if exists public.start_new_season();
