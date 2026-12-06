begin;

alter table public.members add column if not exists archived_at timestamptz;
alter table public.departments add column if not exists archived_at timestamptz;

-- Enforce normalized branch names for new writes without rewriting old branch IDs.
create or replace function private.unique_branch_name() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.name:=regexp_replace(trim(new.name),'[[:space:]]+',' ','g');
  perform pg_advisory_xact_lock(hashtextextended('vo-branch:'||new.company_id::text,0));
  if exists(select 1 from public.branches b where b.company_id=new.company_id and b.id<>new.id
      and lower(regexp_replace(trim(b.name),'[[:space:]]+',' ','g'))=lower(new.name)) then
    raise exception 'Bu şirkətdə eyni adda filial var' using errcode='23505';
  end if;
  return new;
end $$;
drop trigger if exists vo_unique_branch_name on public.branches;
create trigger vo_unique_branch_name before insert or update of name on public.branches
for each row execute function private.unique_branch_name();
grant update(name) on public.branches to authenticated;
drop policy if exists vo_branch_rename on public.branches;
create policy vo_branch_rename on public.branches for update to authenticated
using(private.company_access(company_id,true)) with check(private.company_access(company_id,true));

create table if not exists private.temporary_passwords (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on private.temporary_passwords from public,anon,authenticated;

create or replace function private.track_temporary_password() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.raw_app_meta_data->>'vo_password_reset' is distinct from old.raw_app_meta_data->>'vo_password_reset'
    and new.raw_app_meta_data->>'vo_password_reset' is not null then
    insert into private.temporary_passwords(user_id) values(new.id) on conflict do nothing;
  elsif new.encrypted_password is distinct from old.encrypted_password then
    delete from private.temporary_passwords where user_id=new.id;
  end if;
  return new;
end $$;
drop trigger if exists vo_temporary_password on auth.users;
create trigger vo_temporary_password after update of raw_app_meta_data,encrypted_password on auth.users
for each row execute function private.track_temporary_password();

create or replace function public.password_change_required() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.temporary_passwords where user_id=auth.uid())
$$;
revoke execute on function public.password_change_required() from public,anon;
grant execute on function public.password_change_required() to authenticated;

create or replace function private.company_access(c uuid, admin_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select not public.password_change_required() and exists(
    select 1 from public.members m join public.companies co on co.id=m.company_id
    where m.user_id=auth.uid() and m.company_id=c and m.active and m.archived_at is null and co.active
      and (not admin_only or m.access_role='owner'))
$$;
create or replace function private.branch_access(b uuid, manager_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select not public.password_change_required() and exists(
    select 1 from public.branches br join public.members m on m.company_id=br.company_id
    join public.companies co on co.id=br.company_id
    where br.id=b and m.user_id=auth.uid() and m.active and m.archived_at is null and co.active
      and (m.access_role='owner' or (m.branch_id=b and
        (not manager_only or m.access_role in ('branch_admin','manager','shift_lead')))))
$$;
create or replace function private.owns_member(member uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.password_change_required() and exists(
    select 1 from public.members m join public.companies c on c.id=m.company_id
    where m.id=member and m.user_id=auth.uid() and m.active and m.archived_at is null and c.active)
$$;
create or replace function private.manage_structure(b uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.branch_access(b,true) and exists(
    select 1 from public.branches br join public.members m on m.company_id=br.company_id
    where br.id=b and m.user_id=auth.uid() and m.active and m.archived_at is null
      and (m.access_role='owner' or (m.branch_id=b and m.access_role='branch_admin')))
$$;
create or replace function public.can_provision(c uuid, b uuid, role_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select case
    when role_name='owner' then b is null and public.is_platform_admin()
    when role_name='branch_admin' then private.company_access(c,true) and exists(
      select 1 from public.branches where id=b and company_id=c)
    when role_name in ('manager','shift_lead','worker') then private.manage_structure(b) and exists(
      select 1 from public.branches where id=b and company_id=c)
    else false end
$$;
create or replace function private.member_manageable(member uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.members m where m.id=member
    and m.archived_at is null and m.user_id<>auth.uid()
    and public.can_provision(m.company_id,m.branch_id,m.access_role))
$$;
create or replace function public.set_member_active(member uuid, enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.member_manageable(member) then raise exception 'Bu hesabı idarə etmək icazəniz yoxdur'; end if;
  update public.members set active=enabled where id=member and archived_at is null;
end $$;

create or replace function public.edit_member(member uuid, display_name text, position_name text,
  department uuid, new_role text) returns void
language plpgsql security definer set search_path='' as $$
declare m public.members;
begin
  select * into m from public.members where id=member for update;
  if not private.member_manageable(member) or not public.can_provision(m.company_id,m.branch_id,new_role)
    then raise exception 'Bu əməkdaşı redaktə etmək icazəniz yoxdur'; end if;
  if department is not null and not exists(select 1 from public.departments d
      where d.id=department and d.branch_id=m.branch_id and d.archived_at is null)
    then raise exception 'Aktiv şöbə seçin'; end if;
  update public.members set full_name=trim(display_name),job_title=left(trim(position_name),120),
    department_id=department,access_role=new_role where id=member;
end $$;
create or replace function public.archive_member(member uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m public.members;
begin
  select * into m from public.members where id=member for update;
  if not private.member_manageable(member) then raise exception 'Bu əməkdaşı silmək icazəniz yoxdur'; end if;
  if exists(select 1 from public.shifts s where s.member_id=member and s.arrived_at is not null and s.departed_at is null)
    or exists(select 1 from public.tasks t where t.state<>'done' and member in(t.member_id,t.reviewer_id,t.recipient_id))
    then raise exception 'Əvvəlcə açıq növbəni bitirin və açıq işləri təhvil verin'; end if;
  update public.members set active=false,archived_at=now() where id=member;
end $$;

create or replace function public.managed_auth_account(member uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select m.user_id from public.members m where m.id=member and private.member_manageable(member)
    and not exists(select 1 from public.platform_admins p where p.user_id=m.user_id)
    and not exists(select 1 from public.members other where other.user_id=m.user_id and other.id<>m.id)
$$;

drop policy if exists vo_insert on public.departments;
create policy vo_insert on public.departments for insert to authenticated with check(private.manage_structure(branch_id));
create or replace function private.unique_department_name() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.name:=regexp_replace(trim(new.name),'[[:space:]]+',' ','g');
  perform pg_advisory_xact_lock(hashtextextended('vo-dept:'||new.branch_id::text,0));
  if exists(select 1 from public.departments d where d.branch_id=new.branch_id and d.id<>new.id
      and d.archived_at is null and lower(regexp_replace(trim(d.name),'[[:space:]]+',' ','g'))=lower(new.name)) then
    raise exception 'Bu filialda eyni adda şöbə var' using errcode='23505';
  end if;
  return new;
end $$;
drop trigger if exists vo_unique_department_name on public.departments;
create trigger vo_unique_department_name before insert or update of name on public.departments
for each row execute function private.unique_department_name();
create or replace function public.change_department(department uuid, new_name text default null)
returns void language plpgsql security definer set search_path='' as $$
declare d public.departments;
begin
  select * into d from public.departments where id=department for update;
  if not found or d.archived_at is not null or not private.manage_structure(d.branch_id)
    then raise exception 'Bu şöbəni idarə etmək icazəniz yoxdur'; end if;
  if new_name is null then
    if exists(select 1 from public.members where department_id=d.id and archived_at is null)
      then raise exception 'Əvvəlcə şöbədəki əməkdaşları başqa şöbəyə keçirin'; end if;
    update public.departments set archived_at=now() where id=d.id;
  else
    update public.departments set name=new_name where id=d.id;
  end if;
end $$;

create or replace function private.check_member_department() returns trigger
language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
  if new.department_id is not null then
    select d.archived_at into archived from public.departments d
      where d.id=new.department_id and d.branch_id=new.branch_id for share;
    if not found or archived is not null then raise exception 'Aktiv şöbə seçin'; end if;
  end if;
  return new;
end $$;
drop trigger if exists vo_member_department on public.members;
create trigger vo_member_department before insert or update of department_id,branch_id on public.members
for each row execute function private.check_member_department();
revoke execute on function private.check_member_department() from public,anon;

revoke execute on function private.track_temporary_password(),private.manage_structure(uuid),
  private.member_manageable(uuid),private.unique_branch_name(),private.unique_department_name() from public,anon;
grant execute on function private.manage_structure(uuid) to authenticated;
revoke execute on function public.edit_member(uuid,text,text,uuid,text),public.archive_member(uuid),
  public.managed_auth_account(uuid),public.change_department(uuid,text) from public,anon;
grant execute on function public.edit_member(uuid,text,text,uuid,text),public.archive_member(uuid),
  public.managed_auth_account(uuid),public.change_department(uuid,text) to authenticated;
commit;
