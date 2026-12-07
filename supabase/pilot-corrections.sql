begin;
alter table public.companies add column if not exists archived_at timestamptz;
alter table public.branches add column if not exists archived_at timestamptz;
alter table public.branches add column if not exists active boolean not null default true;
alter table public.members add column if not exists avatar_path text;
drop policy if exists vo_insert on public.branches;
drop policy if exists vo_branch_rename on public.branches;
drop policy if exists vo_read on public.branches;
create policy vo_read on public.branches for select to authenticated using (
  public.is_platform_admin() or (archived_at is null and (private.company_access(company_id,true) or private.branch_access(id))));
revoke insert,update on public.branches from authenticated;
revoke insert(company_id,name,timezone),update(name) on public.branches from authenticated;
drop policy if exists vo_change on public.companies;
create policy vo_change on public.companies for update to authenticated
  using(public.is_platform_admin() and archived_at is null)
  with check(public.is_platform_admin() and archived_at is null);
drop policy if exists vo_insert on public.companies;
revoke insert(name) on public.companies from authenticated;
create or replace function private.branch_access(b uuid, manager_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select not public.password_change_required() and exists(
    select 1 from public.branches br join public.members m on m.company_id=br.company_id
    join public.companies co on co.id=br.company_id
    where br.id=b and br.active and br.archived_at is null and m.user_id=auth.uid()
      and m.active and m.archived_at is null and co.active
      and (m.access_role='owner' or (m.branch_id=b and
        (not manager_only or m.access_role in ('branch_admin','manager','shift_lead')))))
$$;
create or replace function private.owns_member(member uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.password_change_required() and exists(
    select 1 from public.members m join public.companies c on c.id=m.company_id
    left join public.branches b on b.id=m.branch_id
    where m.id=member and m.user_id=auth.uid() and m.active and m.archived_at is null and c.active
      and (m.branch_id is null or (b.active and b.archived_at is null)))
$$;
create or replace function public.can_provision(c uuid,b uuid,role_name text)
returns boolean language sql stable security definer set search_path='' as $$
  select case
    when role_name='owner' then b is null and public.is_platform_admin()
    when role_name='branch_admin' then private.company_access(c,true) and exists(
      select 1 from public.branches where id=b and company_id=c and active and archived_at is null)
    when role_name in ('manager','shift_lead','worker') then private.manage_structure(b) and exists(
      select 1 from public.branches where id=b and company_id=c and active and archived_at is null)
    else false end
$$;
create or replace function private.kiosk_branch(device uuid, device_secret text)
returns uuid language sql stable security definer set search_path='' as $$
  select d.branch_id from public.kiosk_devices d join private.kiosk_keys k on k.device_id=d.id
  join public.branches b on b.id=d.branch_id join public.companies c on c.id=b.company_id
  where d.id=device and d.active and b.active and b.archived_at is null and c.active
    and device_secret ~ '^[a-f0-9]{64}$' and k.secret_digest=sha256(convert_to(device_secret,'UTF8'))
$$;

create table if not exists public.service_contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies,
  branch_id uuid references public.branches,
  monthly_azn numeric(12,2) not null check(monthly_azn>=0),
  terms text not null check(length(terms) between 1 and 8000),
  starts_on date not null,
  pdf_path text,
  paid_azn numeric(12,2) not null default 0 check(paid_azn>=0)
);
create unique index if not exists one_company_contract on public.service_contracts(company_id) where branch_id is null;
create unique index if not exists one_branch_contract on public.service_contracts(branch_id) where branch_id is not null;
alter table public.service_contracts enable row level security;
revoke all on public.service_contracts from public,anon,authenticated;
grant select on public.service_contracts to authenticated;
drop policy if exists vo_contract_admin on public.service_contracts;
create policy vo_contract_admin on public.service_contracts for select to authenticated using(public.is_platform_admin());

create or replace function public.platform_structure(
  operation text, company uuid default null, branch uuid default null, label text default null,
  enabled boolean default true, amount numeric default null, terms_text text default null, starts date default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if not public.is_platform_admin() then raise exception 'Platforma admini icazəsi lazımdır'; end if;
  if operation='create_company' then
    perform pg_advisory_xact_lock(hashtextextended('vo-company-name',0));
    if exists(select 1 from public.companies c where c.archived_at is null and lower(trim(c.name))=lower(trim(label)))
      then raise exception 'Bu adda şirkət artıq mövcuddur'; end if;
    insert into public.companies(name) values(trim(label)) returning id into company;
    insert into public.service_contracts(company_id,monthly_azn,terms,starts_on)
      values(company,amount,trim(terms_text),starts);
    return company;
  elsif operation='create_branch' then
    perform 1 from public.companies c where c.id=company and c.active and c.archived_at is null for update;
    if not found then raise exception 'Aktiv şirkəti seçin'; end if;
    insert into public.branches(company_id,name) values(company,trim(label)) returning id into target;
    insert into public.service_contracts(company_id,branch_id,monthly_azn,terms,starts_on)
      values(company,target,amount,trim(terms_text),starts);
  elsif operation='edit_branch' then
    update public.branches b set name=trim(label),active=enabled
      where b.id=branch and b.company_id=company and b.archived_at is null returning id into target;
  elsif operation='archive_branch' then
    update public.branches b set active=false,archived_at=now()
      where b.id=branch and b.company_id=company and b.archived_at is null returning id into target;
  elsif operation='archive_company' then
    update public.companies c set active=false,archived_at=now()
      where c.id=company and c.archived_at is null returning id into target;
    update public.branches b set active=false,archived_at=now()
      where b.company_id=target and b.archived_at is null;
  else raise exception 'Əməliyyat yanlışdır';
  end if;
  if target is null then raise exception 'Qeyd tapılmadı'; end if;
  return target;
end $$;

create or replace function public.save_service_contract(company uuid, branch uuid, amount numeric,
  terms_text text, starts date, paid numeric, document text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if not public.is_platform_admin() then raise exception 'Platforma admini icazəsi lazımdır'; end if;
  perform 1 from public.companies c where c.id=company and c.archived_at is null for update;
  if not found or (branch is not null and not exists(select 1 from public.branches b
    where b.id=branch and b.company_id=company and b.archived_at is null)) then raise exception 'Şirkət və filialı yoxlayın'; end if;
  if document is not null and not exists(select 1 from storage.objects o where o.bucket_id='vo-contracts'
    and o.name=document and split_part(document,'/',1)=auth.uid()::text)
    then raise exception 'PDF tapılmadı'; end if;
  update public.service_contracts c set monthly_azn=amount,terms=trim(terms_text),starts_on=starts,
    paid_azn=paid,pdf_path=coalesce(document,c.pdf_path)
    where c.company_id=company and c.branch_id is not distinct from branch returning id into target;
  if target is null then
    insert into public.service_contracts(company_id,branch_id,monthly_azn,terms,starts_on,paid_azn,pdf_path)
      values(company,branch,amount,trim(terms_text),starts,paid,document) returning id into target;
  end if;
  return target;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('vo-contracts','vo-contracts',false,10485760,array['application/pdf']),
      ('vo-avatars','vo-avatars',false,100000,array['image/jpeg'])
on conflict(id) do nothing;
drop policy if exists vo_contract_files on storage.objects;
create policy vo_contract_files on storage.objects for select to authenticated
  using(bucket_id='vo-contracts' and public.is_platform_admin());
drop policy if exists vo_contract_write on storage.objects;
create policy vo_contract_write on storage.objects for insert to authenticated
  with check(bucket_id='vo-contracts' and public.is_platform_admin() and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists vo_avatar_write on storage.objects;
create policy vo_avatar_write on storage.objects for insert to authenticated
  with check(bucket_id='vo-avatars' and split_part(name,'/',1)=auth.uid()::text and not public.password_change_required());
drop policy if exists vo_avatar_read on storage.objects;
create policy vo_avatar_read on storage.objects for select to authenticated using(bucket_id='vo-avatars' and (
  split_part(name,'/',1)=auth.uid()::text or exists(select 1 from public.members m where m.avatar_path=name)));
drop policy if exists vo_avatar_delete on storage.objects;
create policy vo_avatar_delete on storage.objects for delete to authenticated using(bucket_id='vo-avatars' and
  split_part(name,'/',1)=auth.uid()::text and not exists(select 1 from public.members m where m.avatar_path=name));
create or replace function public.set_profile_avatar(path text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.password_change_required() or split_part(path,'/',1)<>auth.uid()::text or not exists(
    select 1 from storage.objects o where o.bucket_id='vo-avatars' and o.name=path
  ) then raise exception 'Profil rəsmi tapılmadı'; end if;
  update public.members m set avatar_path=path where m.user_id=auth.uid() and private.owns_member(m.id);
  if not found then raise exception 'Aktiv profil tapılmadı'; end if;
end $$;

create or replace function public.edit_published_shift(shift uuid, starts timestamptz, ends timestamptz,
  break_starts timestamptz, break_ends timestamptz, leave_shift boolean, previous_start timestamptz,
  previous_end timestamptz, previous_break_start timestamptz, previous_break_end timestamptz, previous_leave boolean)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts;
begin
  select * into s from public.shifts where id=shift for update;
  if not found or not private.branch_access(s.branch_id,true) then raise exception 'Növbə əlçatan deyil'; end if;
  if s.arrived_at is not null then raise exception 'Başlanmış növbə redaktə edilə bilməz'; end if;
  if row(s.planned_start,s.planned_end,s.planned_break_start,s.planned_break_end,s.on_leave)
      is distinct from row(previous_start,previous_end,previous_break_start,previous_break_end,previous_leave) then
    raise exception 'Növbə dəyişdirilib. Təqvimi yeniləyin';
  end if;
  if starts is null or ends is null or ends<=starts or (break_starts is null)<>(break_ends is null)
    or (break_starts is not null and (break_starts<starts or break_ends>ends or break_ends<=break_starts))
    then raise exception 'Növbə və fasilə vaxtlarını yoxlayın'; end if;
  update public.shifts set planned_start=starts,planned_end=ends,
    planned_break_start=break_starts,planned_break_end=break_ends,on_leave=leave_shift where id=s.id;
end $$;

alter table public.feedback_tickets add column if not exists reusable boolean not null default false;
alter table public.feedback_tickets add column if not exists last_response_at timestamptz;
create or replace function public.issue_feedback_station(branch uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare token uuid;
begin
  if not private.branch_access(branch,true) then raise exception 'İcazə yoxdur'; end if;
  insert into public.feedback_tickets(branch_id,expires_at,reusable) values(branch,now()+interval '12 hours',true)
    returning id into token;
  return token;
end $$;
create or replace function public.feedback_form(ticket uuid) returns table(branch_name text,reasons jsonb)
language sql stable security definer set search_path='' as $$
  select b.name,coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label))
    from public.reasons r where r.branch_id=b.id and r.category='feedback' and r.active),'[]'::jsonb)
  from public.feedback_tickets t join public.branches b on b.id=t.branch_id
  join public.companies c on c.id=b.company_id
  where c.active and b.active and b.archived_at is null and t.id=ticket and t.used_at is null and t.expires_at>now()
$$;
create or replace function public.submit_feedback(ticket uuid, answer text, reason uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  update public.feedback_tickets t set used_at=case when t.reusable then null else now() end,last_response_at=now()
  where t.id=ticket and t.used_at is null and t.expires_at>now()
    and (t.last_response_at is null or t.last_response_at<=now()-interval '5 seconds')
    and exists(select 1 from public.branches br join public.companies c on c.id=br.company_id
      where br.id=t.branch_id and br.active and br.archived_at is null and c.active)
  returning t.branch_id into b;
  if not found then raise exception 'Rəy keçidi bağlıdır və ya yeni rəy üçün gözləmək lazımdır'; end if;
  if reason is not null and (answer<>'no' or not private.valid_reason(reason,b,'feedback'))
    then raise exception 'Səbəb yanlışdır'; end if;
  insert into public.feedback(branch_id,response,reason_id) values(b,answer,reason);
end $$;

revoke execute on function public.platform_structure(text,uuid,uuid,text,boolean,numeric,text,date),
 public.save_service_contract(uuid,uuid,numeric,text,date,numeric,text),public.set_profile_avatar(text),
 public.edit_published_shift(uuid,timestamptz,timestamptz,timestamptz,timestamptz,boolean,timestamptz,timestamptz,timestamptz,timestamptz,boolean),
 public.issue_feedback_station(uuid) from public,anon;
grant execute on function public.platform_structure(text,uuid,uuid,text,boolean,numeric,text,date),
 public.save_service_contract(uuid,uuid,numeric,text,date,numeric,text),public.set_profile_avatar(text),
 public.edit_published_shift(uuid,timestamptz,timestamptz,timestamptz,timestamptz,boolean,timestamptz,timestamptz,timestamptz,timestamptz,boolean),
 public.issue_feedback_station(uuid) to authenticated;
commit;
