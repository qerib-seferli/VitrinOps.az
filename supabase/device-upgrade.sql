begin;
create table if not exists public.kiosk_devices (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  name text not null check(length(trim(name)) between 1 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists private.kiosk_keys (
  device_id uuid primary key references public.kiosk_devices,
  secret_digest bytea not null
);
alter table public.kiosk_devices enable row level security;
revoke all on public.kiosk_devices,private.kiosk_keys from public,anon,authenticated;
grant select on public.kiosk_devices to authenticated;
drop policy if exists vo_kiosk_read on public.kiosk_devices;
create policy vo_kiosk_read on public.kiosk_devices for select to authenticated
using(private.manage_structure(branch_id));
drop trigger if exists vo_audit on public.kiosk_devices;
create trigger vo_audit after insert or update on public.kiosk_devices
for each row execute function private.audit_change();

create or replace function public.create_kiosk(branch uuid, device_name text, device_secret text)
returns uuid language plpgsql security definer set search_path='' as $$
declare device uuid;
begin
  if not private.manage_structure(branch) then raise exception 'Cihazı yalnız filial və ya şirkət admini qoşa bilər'; end if;
  if device_secret is null or device_secret !~ '^[a-f0-9]{64}$' then raise exception 'Cihaz açarı yanlışdır'; end if;
  insert into public.kiosk_devices(branch_id,name) values(branch,trim(device_name)) returning id into device;
  insert into private.kiosk_keys values(device,sha256(convert_to(device_secret,'UTF8')));
  return device;
end $$;
create or replace function public.disable_kiosk(device uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.kiosk_devices d set active=false where d.id=device and private.manage_structure(d.branch_id);
  if not found then raise exception 'Cihaz əlçatan deyil'; end if;
end $$;
create or replace function private.kiosk_branch(device uuid, device_secret text)
returns uuid language sql stable security definer set search_path='' as $$
  select d.branch_id from public.kiosk_devices d join private.kiosk_keys k on k.device_id=d.id
  join public.branches b on b.id=d.branch_id join public.companies c on c.id=b.company_id
  where d.id=device and d.active and c.active and device_secret ~ '^[a-f0-9]{64}$'
    and k.secret_digest=sha256(convert_to(device_secret,'UTF8'))
$$;
create or replace function public.kiosk_roster(device uuid, device_secret text)
returns table(member_id uuid, full_name text)
language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  b:=private.kiosk_branch(device,device_secret);
  if b is null then raise exception 'Cihazın bağlantısı etibarsızdır'; end if;
  return query select m.id,m.full_name from public.members m
  where m.branch_id=b and m.active and m.archived_at is null and m.access_role='worker'
    and not exists(select 1 from public.platform_admins p where p.user_id=m.user_id)
    and not exists(select 1 from public.members x where x.user_id=m.user_id and x.id<>m.id and x.active)
  order by m.full_name,m.id;
end $$;
create or replace function public.kiosk_login_target(device uuid, device_secret text, employee uuid)
returns table(user_id uuid, email text)
language sql stable security definer set search_path='' as $$
  select u.id,u.email::text from public.kiosk_roster(device,device_secret) r
  join public.members m on m.id=r.member_id join auth.users u on u.id=m.user_id
  where r.member_id=employee
$$;
revoke execute on function private.kiosk_branch(uuid,text) from public,anon,authenticated;
revoke execute on function public.create_kiosk(uuid,text,text),public.disable_kiosk(uuid),
 public.kiosk_roster(uuid,text),public.kiosk_login_target(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.create_kiosk(uuid,text,text),public.disable_kiosk(uuid) to authenticated;
grant execute on function public.kiosk_roster(uuid,text) to anon,authenticated;
grant execute on function public.kiosk_login_target(uuid,text,uuid) to service_role;

create table if not exists public.company_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies,
  plan_name text not null check(length(trim(plan_name)) between 1 and 120),
  status text not null check(status in ('trial','active','past_due','cancelled')),
  period_end date,
  created_at timestamptz not null default now()
);
alter table public.company_subscriptions enable row level security;
revoke all on public.company_subscriptions from public,anon,authenticated;
grant select,insert(company_id,plan_name,status,period_end) on public.company_subscriptions to authenticated;
drop policy if exists vo_subscription_read on public.company_subscriptions;
drop policy if exists vo_subscription_insert on public.company_subscriptions;
create policy vo_subscription_read on public.company_subscriptions for select to authenticated
using(public.is_platform_admin() or private.company_access(company_id,true));
create policy vo_subscription_insert on public.company_subscriptions for insert to authenticated
with check(public.is_platform_admin());
drop trigger if exists vo_audit on public.company_subscriptions;
create trigger vo_audit after insert on public.company_subscriptions
for each row execute function private.audit_change();
commit;
