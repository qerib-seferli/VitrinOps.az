begin;

alter table public.kiosk_devices add column if not exists face_enabled boolean not null default false;

create table if not exists private.kiosk_faces (
  member_id uuid primary key references public.members(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text not null,
  version uuid not null default gen_random_uuid()
);
create table if not exists private.kiosk_face_challenges (
  id uuid primary key,
  device_id uuid not null references public.kiosk_devices(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  binding bytea not null,
  operation text not null check (operation in ('enroll','login')),
  face_version uuid,
  created_at timestamptz not null default now(),
  used boolean not null default false
);
create index if not exists kiosk_face_challenge_age on private.kiosk_face_challenges(created_at);
create table if not exists private.kiosk_face_limits (
  subject uuid primary key,
  next_attempt timestamptz not null
);
revoke all on private.kiosk_faces,private.kiosk_face_challenges,private.kiosk_face_limits from public,anon,authenticated;

create or replace function public.set_kiosk_face_enabled(device uuid, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.kiosk_devices d set face_enabled=enabled where d.id=device
    and d.archived_at is null and private.manage_structure(d.branch_id);
  if not found then raise exception 'Cihaz əlçatan deyil'; end if;
end $$;

create or replace function public.revoke_kiosk_face(employee uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.members m where m.id=employee and private.manage_structure(m.branch_id)) then
    raise exception 'Əməkdaş əlçatan deyil';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(employee::text,65));
  delete from private.kiosk_faces where member_id=employee;
  delete from private.kiosk_face_challenges where member_id=employee;
end $$;

create or replace function public.kiosk_face_status(device uuid, device_secret text, employee uuid)
returns jsonb language sql security definer set search_path='' as $$
  select jsonb_build_object('enabled',d.face_enabled,'enrolled',f.member_id is not null)
  from public.kiosk_login_target(device,device_secret,employee) t
  join public.kiosk_devices d on d.id=device
  left join private.kiosk_faces f on f.member_id=employee and f.user_id=t.user_id
$$;

create or replace function public.kiosk_face_step(
  device uuid, device_secret text, employee uuid, expected_user uuid,
  step text, challenge uuid default null, mode text default null, image text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_user_id uuid;
  enabled boolean;
  saved private.kiosk_faces%rowtype;
  attempt private.kiosk_face_challenges%rowtype;
  digest bytea := sha256(convert_to(device_secret,'UTF8'));
begin
  select t.user_id,d.face_enabled into current_user_id,enabled
    from public.kiosk_login_target(device,device_secret,employee) t
    join public.kiosk_devices d on d.id=device for share of d;
  if current_user_id is distinct from expected_user or current_user_id is null then
    raise exception 'Cihaz və ya əməkdaş əlçatan deyil';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(employee::text,65));
  select * into saved from private.kiosk_faces f where f.member_id=employee and f.user_id=expected_user;
  if step='remove' then
    delete from private.kiosk_faces f where f.member_id=employee and f.user_id=expected_user;
    delete from private.kiosk_face_challenges c where c.member_id=employee;
    return '{}'::jsonb;
  end if;
  if not enabled then raise exception 'Bu cihazda üzlə giriş söndürülüb'; end if;
  if step='reserve' then
    if mode='login' and saved.version is null then raise exception 'Üz qeydiyyatı yoxdur'; end if;
    insert into private.kiosk_face_limits as l values (device, now()+interval '8 seconds')
      on conflict(subject) do update set next_attempt=excluded.next_attempt where l.next_attempt<=now();
    if not found then raise exception 'face_rate_limit'; end if;
    insert into private.kiosk_face_limits as l values (employee, now()+interval '15 seconds')
      on conflict(subject) do update set next_attempt=excluded.next_attempt where l.next_attempt<=now();
    if not found then raise exception 'face_rate_limit'; end if;
    delete from private.kiosk_face_challenges where created_at<now()-interval '3 minutes';
    delete from private.kiosk_face_limits where next_attempt<now()-interval '1 day';
  elsif step='register' then
    if mode='login' and saved.version is null then raise exception 'Üz qeydiyyatı yoxdur'; end if;
    insert into private.kiosk_face_challenges(id,device_id,member_id,user_id,binding,operation,face_version)
      values(challenge,device,employee,expected_user,digest,mode,saved.version);
  elsif step in ('consume','finish') then
    select * into attempt from private.kiosk_face_challenges c
      where c.id=challenge and c.device_id=device and c.member_id=employee
      and c.user_id=expected_user and c.binding=digest and c.created_at>now()-interval '3 minutes'
      and c.face_version is not distinct from saved.version for update;
    if not found or (step='consume' and attempt.used) or (step='finish' and not attempt.used) then
      raise exception 'Üz yoxlamasının vaxtı bitib. Yenidən başladın';
    end if;
    if step='consume' then
      update private.kiosk_face_challenges set used=true where id=challenge;
      return jsonb_build_object('mode',attempt.operation,'reference',
        case when attempt.operation='login' then saved.reference end);
    end if;
    delete from private.kiosk_face_challenges where id=challenge;
    if attempt.operation='enroll' then
      if image is null or length(image)>1500000 then raise exception 'Üz nümunəsi etibarsızdır'; end if;
      insert into private.kiosk_faces as f(member_id,user_id,reference) values(employee,expected_user,image)
        on conflict(member_id) do update set reference=excluded.reference, user_id=excluded.user_id, version=gen_random_uuid();
    end if;
  else
    raise exception 'Əməliyyat dəstəklənmir';
  end if;
  return '{}'::jsonb;
end $$;

create or replace function private.revoke_kiosk_face_on_device_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.kiosk_face_challenges where device_id=new.id;
  return new;
end $$;
drop trigger if exists vo_revoke_kiosk_face on public.kiosk_devices;
create trigger vo_revoke_kiosk_face after update on public.kiosk_devices for each row
when ((old.active,old.archived_at,old.face_enabled)
  is distinct from (new.active,new.archived_at,new.face_enabled))
execute function private.revoke_kiosk_face_on_device_change();

-- Deactivation, role changes and branch transfers invalidate enrollment.
create or replace function private.revoke_kiosk_face_on_member_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.kiosk_faces where member_id=new.id;
  delete from private.kiosk_face_challenges where member_id=new.id;
  return new;
end $$;
drop trigger if exists vo_revoke_kiosk_face on public.members;
create trigger vo_revoke_kiosk_face after update on public.members for each row
when ((old.active,old.archived_at,old.branch_id,old.access_role,old.user_id)
  is distinct from (new.active,new.archived_at,new.branch_id,new.access_role,new.user_id))
execute function private.revoke_kiosk_face_on_member_change();

revoke all on function public.set_kiosk_face_enabled(uuid,boolean), public.revoke_kiosk_face(uuid),
 public.kiosk_face_status(uuid,text,uuid),
 public.kiosk_face_step(uuid,text,uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.set_kiosk_face_enabled(uuid,boolean), public.revoke_kiosk_face(uuid) to authenticated;
grant execute on function public.kiosk_face_status(uuid,text,uuid) to service_role;
grant execute on function public.kiosk_face_step(uuid,text,uuid,uuid,text,uuid,text,text) to service_role;

create table if not exists private.kiosk_face_enrollment_codes (
  member_id uuid primary key references public.members(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  digest bytea not null,
  expires_at timestamptz not null
);
revoke all on private.kiosk_face_enrollment_codes from public, anon, authenticated;

create or replace function private.revoke_kiosk_face_on_member_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.kiosk_faces where member_id=new.id;
  delete from private.kiosk_face_challenges where member_id=new.id;
  delete from private.kiosk_face_enrollment_codes where member_id=new.id;
  return new;
end $$;

create or replace function public.issue_kiosk_face_enrollment(employee uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  worker public.members%rowtype;
  code text := substr(replace(gen_random_uuid()::text,'-',''),1,24);
begin
  select m.* into worker from public.members m
  where m.id=employee and m.access_role='worker' and m.active and m.user_id is not null
    and private.manage_structure(m.branch_id);
  if not found then raise exception 'Əməkdaş əlçatan deyil'; end if;
  perform pg_advisory_xact_lock(hashtextextended(employee::text,65));
  insert into private.kiosk_face_enrollment_codes values
    (employee,worker.user_id,worker.branch_id,sha256(convert_to(code,'UTF8')),now()+interval '10 minutes')
  on conflict(member_id) do update set user_id=excluded.user_id,branch_id=excluded.branch_id,
    digest=excluded.digest,expires_at=excluded.expires_at;
  delete from private.kiosk_face_challenges c where c.member_id=employee and c.operation='enroll';
  return code;
end $$;

create or replace function public.kiosk_face_enrollment(
  device uuid, device_secret text, employee uuid, expected_user uuid,
  enrollment_code text, completion boolean, challenge uuid default null, image text default null
) returns boolean language plpgsql security definer set search_path='' as $$
declare
  current_branch uuid;
begin
  select d.branch_id into current_branch
  from public.kiosk_login_target(device,device_secret,employee) target
  join public.kiosk_devices d on d.id=device
  where target.user_id=expected_user and d.face_enabled for share of d;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(employee::text,65));
  if not exists (
    select 1 from private.kiosk_face_enrollment_codes c
    where c.member_id=employee and c.user_id=expected_user and c.branch_id=current_branch
      and c.expires_at>now() and c.digest=sha256(convert_to(enrollment_code,'UTF8'))
  ) then return false; end if;
  if completion then
    perform public.kiosk_face_step(device,device_secret,employee,expected_user,'finish',challenge,'enroll',image);
    delete from private.kiosk_face_enrollment_codes c where c.member_id=employee;
  end if;
  return true;
end $$;

create or replace function public.revoke_kiosk_face(employee uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.members m where m.id=employee and private.manage_structure(m.branch_id)) then
    raise exception 'Əməkdaş əlçatan deyil';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(employee::text,65));
  delete from private.kiosk_faces where member_id=employee;
  delete from private.kiosk_face_challenges where member_id=employee;
  delete from private.kiosk_face_enrollment_codes where member_id=employee;
end $$;

revoke all on function public.issue_kiosk_face_enrollment(uuid) from public, anon, authenticated;
grant execute on function public.issue_kiosk_face_enrollment(uuid) to authenticated;
revoke all on function public.kiosk_face_enrollment(uuid,text,uuid,uuid,text,boolean,uuid,text) from public, anon, authenticated;
grant execute on function public.kiosk_face_enrollment(uuid,text,uuid,uuid,text,boolean,uuid,text) to service_role;
commit;
