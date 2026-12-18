-- 29_developer_access.sql
-- The website's developer (Saul) has default access to everything, whatever role he holds on the committee.
-- Adds is_developer() and lets it count as site admin, as someone who can appoint officers, and as someone who can appoint any role.
-- Safe to run again.

create or replace function public.is_developer() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and lower(email) = 'saulestoo@gmail.com'); $$;

create or replace function public.is_site_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and role = 'admin') or public.is_developer(); $$;

create or replace function public.can_appoint_officers() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved' and lower(email) in ('kenrhoparktennisclub@gmail.com', 'saulestoo@gmail.com')) or public.is_developer(); $$;

revoke execute on function public.is_developer() from public, anon; grant execute on function public.is_developer() to authenticated;

create or replace function public.appoint_officer(p_email text, p_role text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_old text; v_me text; v_msg text := ''; r record; v_found boolean;
        v_club boolean := public.is_club_account(); v_exec boolean := public.is_executive(); v_dev boolean := public.is_developer();
begin
  if not (v_club or v_exec or v_dev) then raise exception 'Only the executive can change who holds a role.'; end if;
  if v_email = '' or position('@' in v_email) = 0 then raise exception 'Enter a valid email address.'; end if;
  if p_role not in ('treasurer','secretary','chairman','committee','coach','admin','member') then raise exception 'Unknown role.'; end if;
  if v_email = 'kenrhoparktennisclub@gmail.com' then raise exception 'The club account cannot be changed.'; end if;
  select role into v_old from public.profiles where lower(email) = v_email; v_found := found;
  if v_old is null then select role into v_old from public.staff_roles where lower(email) = v_email; end if;
  select email into v_me from public.profiles where id = auth.uid();
  if not v_dev then
  if v_club and not v_exec then
      if p_role not in ('treasurer','secretary','chairman') then raise exception 'The club account only appoints the executive (chairman, secretary, treasurer). The executive adds and removes everyone else.'; end if;
    else
      if p_role in ('treasurer','secretary','chairman') then raise exception 'Only the club account appoints the executive.'; end if;
      if v_old in ('treasurer','secretary','chairman') then raise exception 'Executive members can only be replaced when the club account appoints someone new.'; end if;
      if v_email = lower(coalesce(v_me,'')) then raise exception 'You cannot change your own role.'; end if;
    end if;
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
