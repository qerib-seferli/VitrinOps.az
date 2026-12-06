begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
do $$
begin
  if not exists (
    select 1 from auth.users where id = '5f8c7fe1-117b-4882-b895-6e7b8b5c57e4'
    and lower(email) = 'qerib.seferli@vitrinops.az'
  ) then raise exception 'Platforma admininin Auth hesabı və UID uyğun deyil'; end if;
  insert into public.platform_admins values ('5f8c7fe1-117b-4882-b895-6e7b8b5c57e4')
  on conflict do nothing;
end $$;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  active boolean not null default true
);
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies,
  name text not null check (length(trim(name)) between 1 and 120),
  timezone text not null default 'Asia/Baku',
  unique (id, company_id)
);
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  name text not null check (length(trim(name)) between 1 and 120),
  unique (id, branch_id)
);
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users,
  company_id uuid not null references public.companies,
  branch_id uuid,
  department_id uuid,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  job_title text not null default '',
  access_role text not null check (access_role in ('owner','branch_admin','manager','shift_lead','worker')),
  active boolean not null default true,
  foreign key (branch_id,company_id) references public.branches(id,company_id),
  foreign key (department_id,branch_id) references public.departments(id,branch_id),
  check ((access_role = 'owner') = (branch_id is null)),
  check (department_id is null or branch_id is not null),
  unique (id,branch_id),
  unique nulls not distinct (user_id,company_id,branch_id)
);
create index if not exists members_user_idx on public.members(user_id) where active;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.platform_admins where user_id = auth.uid()) $$;
create or replace function private.company_access(c uuid, admin_only boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members m join public.companies co on co.id=m.company_id
    where m.user_id=auth.uid() and m.company_id=c and m.active and co.active
    and (not admin_only or m.access_role='owner'))
$$;
create or replace function private.branch_access(b uuid, manager_only boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.branches br join public.members m on m.company_id=br.company_id
    join public.companies co on co.id=br.company_id
    where br.id=b and m.user_id=auth.uid() and m.active and co.active
    and (m.access_role='owner' or (m.branch_id=b and
      (not manager_only or m.access_role in ('branch_admin','manager','shift_lead')))))
$$;
create or replace function private.owns_member(member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members m join public.companies c on c.id=m.company_id
    where m.id=member and m.user_id=auth.uid() and m.active and c.active)
$$;
create or replace function public.can_provision(c uuid, b uuid, role_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when role_name='owner' then b is null and public.is_platform_admin()
    when role_name not in ('branch_admin','manager','shift_lead','worker') then false
    else exists(select 1 from public.branches br join public.companies co on co.id=br.company_id
      where br.id=b and br.company_id=c and co.active and (
        private.company_access(c,true) or (role_name<>'branch_admin' and exists(
          select 1 from public.members m where m.branch_id=b and m.user_id=auth.uid()
          and m.access_role='branch_admin' and m.active))))
  end
$$;
create or replace function public.set_member_active(member uuid, enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where id=member;
  if not found or not public.can_provision(m.company_id,m.branch_id,m.access_role)
    then raise exception 'Bu hesabı idarə etmək icazəniz yoxdur'; end if;
  update public.members set active=enabled where id=member;
end $$;

create table if not exists public.reasons (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  category text not null check (category in ('delay','early','obstacle','extension','substitution','rework','break','feedback','appeal')),
  label text not null check (length(trim(label)) between 1 and 160),
  active boolean not null default true,
  unique(id,branch_id),
  unique(branch_id,category,label)
);
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  member_id uuid not null,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  planned_break_start timestamptz,
  planned_break_end timestamptz,
  arrived_at timestamptz,
  departed_at timestamptz,
  arrival_order integer,
  delay_reason uuid,
  early_reason uuid,
  on_leave boolean not null default false,
  check (planned_end > planned_start),
  check ((planned_break_start is null and planned_break_end is null) or
    (planned_break_start >= planned_start and planned_break_end <= planned_end and planned_break_end > planned_break_start)),
  foreign key (member_id,branch_id) references public.members(id,branch_id),
  foreign key (delay_reason,branch_id) references public.reasons(id,branch_id),
  foreign key (early_reason,branch_id) references public.reasons(id,branch_id),
  unique(id,branch_id),
  unique (member_id,planned_start)
);
create unique index if not exists one_open_shift on public.shifts(member_id)
where arrived_at is not null and departed_at is null;
create table if not exists public.breaks (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.shifts,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  reason_id uuid references public.reasons
);
create unique index if not exists one_open_break on public.breaks(shift_id) where ended_at is null;

create table if not exists public.workflow_templates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  name text not null check (length(trim(name)) between 1 and 120),
  spec jsonb not null default '[]' check (jsonb_typeof(spec)='array'),
  updated_at timestamptz not null default now(),
  unique(id,branch_id)
);
create table if not exists public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null,
  branch_id uuid not null,
  title text not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  foreign key(template_id,branch_id) references public.workflow_templates(id,branch_id),
  unique(id,branch_id)
);
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  run_id uuid,
  step_key text,
  title text not null check (length(trim(title)) between 1 and 160),
  criterion text not null default '',
  member_id uuid not null,
  reviewer_id uuid,
  recipient_id uuid,
  duration_minutes int not null check (duration_minutes between 1 and 1440),
  available_at timestamptz not null default now(),
  started_at timestamptz,
  due_at timestamptz,
  completed_at timestamptz,
  state text not null default 'waiting' check (state in ('waiting','doing','blocked','handoff','review','done')),
  photo_required boolean not null default false,
  rating_required boolean not null default false,
  reason_id uuid,
  check (recipient_id is distinct from member_id),
  check (reviewer_id is distinct from member_id),
  foreign key(run_id,branch_id) references public.workflow_runs(id,branch_id),
  foreign key(member_id,branch_id) references public.members(id,branch_id),
  foreign key(reviewer_id,branch_id) references public.members(id,branch_id),
  foreign key(recipient_id,branch_id) references public.members(id,branch_id),
  foreign key(reason_id,branch_id) references public.reasons(id,branch_id),
  unique(run_id,step_key),
  unique(id,branch_id)
);
create index if not exists tasks_branch_idx on public.tasks(branch_id,available_at);
create table if not exists public.task_dependencies (
  task_id uuid not null references public.tasks,
  predecessor_id uuid not null references public.tasks,
  primary key (task_id,predecessor_id),
  check (task_id<>predecessor_id)
);
create table if not exists public.task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks,
  actor uuid references auth.users,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.extension_requests (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks,
  minutes int not null check (minutes between 1 and 60),
  reason_id uuid not null references public.reasons,
  requested_at timestamptz not null default now(),
  decision boolean,
  decided_at timestamptz
);
create unique index if not exists one_pending_extension on public.extension_requests(task_id) where decision is null;
create table if not exists public.proofs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks,
  uploaded_by uuid not null references auth.users,
  object_path text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '48 hours'),
  deleted_at timestamptz
);
create index if not exists proofs_expiry_idx on public.proofs(expires_at) where deleted_at is null;
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks,
  reviewer_user_id uuid not null references auth.users,
  accepted boolean not null,
  rating int check (rating between 1 and 5),
  reason_id uuid references public.reasons,
  proof_id uuid unique references public.proofs,
  created_at timestamptz not null default now()
);
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  response text not null check (response in ('yes','neutral','no')),
  reason_id uuid,
  created_at timestamptz not null default now(),
  foreign key(reason_id,branch_id) references public.reasons(id,branch_id)
);
create table if not exists public.feedback_tickets (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  expires_at timestamptz not null default now()+interval '10 minutes',
  used_at timestamptz
);
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  actor uuid,
  table_name text not null,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create or replace function private.audit_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.audit_events(actor,table_name,action,before_data,after_data)
  values(auth.uid(),tg_table_name,tg_op,to_jsonb(old),to_jsonb(new));
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['companies','branches','departments','members','reasons','shifts','breaks','workflow_templates','workflow_runs','tasks','extension_requests','reviews'] loop
    execute format('drop trigger if exists vo_audit on public.%I',t);
    execute format('create trigger vo_audit after insert or update or delete on public.%I for each row execute function private.audit_change()',t);
  end loop;
end $$;

create or replace function private.valid_reason(r uuid,b uuid,c text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.reasons where id=r and branch_id=b and category=c and active)
$$;
create or replace function public.shift_action(shift uuid, operation text, reason uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts; ts timestamptz := clock_timestamp(); seq int; zone text;
begin
  select * into s from public.shifts where id=shift for update;
  if not found or not private.owns_member(s.member_id) or s.on_leave then raise exception 'Növbə əlçatan deyil'; end if;
  case operation
    when 'arrive' then
      if s.arrived_at is not null then return; end if;
      if ts < s.planned_start-interval '2 hours' or ts>=s.planned_end then raise exception 'Növbə üçün giriş vaxtı uyğun deyil'; end if;
      if ts>s.planned_start and not private.valid_reason(reason,s.branch_id,'delay') then raise exception 'Gecikmə səbəbini seçin'; end if;
      select timezone into zone from public.branches where id=s.branch_id;
      perform pg_advisory_xact_lock(hashtextextended(s.branch_id::text,0));
      select coalesce(max(arrival_order),0)+1 into seq from public.shifts
        where branch_id=s.branch_id and (arrived_at at time zone zone)::date=(ts at time zone zone)::date;
      update public.shifts set arrived_at=ts,arrival_order=seq,
        delay_reason=case when ts>s.planned_start then reason end where id=shift;
    when 'depart' then
      if s.departed_at is not null then return; end if;
      if s.arrived_at is null then raise exception 'Əvvəlcə işə başlayın'; end if;
      if ts<s.planned_end and not private.valid_reason(reason,s.branch_id,'early') then raise exception 'Erkən çıxış səbəbini seçin'; end if;
      update public.breaks set ended_at=ts where shift_id=shift and ended_at is null;
      update public.shifts set departed_at=ts, early_reason=case when ts<s.planned_end then reason end where id=shift;
    when 'break_start' then
      if s.arrived_at is null or s.departed_at is not null then raise exception 'Aktiv növbə yoxdur'; end if;
      if s.planned_break_start is not null and ts>s.planned_break_start and not private.valid_reason(reason,s.branch_id,'break')
        then raise exception 'Fasilə səbəbini seçin'; end if;
      insert into public.breaks(shift_id,started_at,reason_id) values(shift,ts,
        case when private.valid_reason(reason,s.branch_id,'break') then reason end) on conflict do nothing;
    when 'break_end' then
      update public.breaks set ended_at=ts where shift_id=shift and ended_at is null;
    else raise exception 'Naməlum əməliyyat';
  end case;
end $$;

create or replace function public.launch_workflow(template uuid, start_at timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare w public.workflow_templates; run uuid; step jsonb; dep text; current_key text;
begin
  select * into w from public.workflow_templates where id=template;
  if not found or not private.branch_access(w.branch_id,true) then raise exception 'İcazə yoxdur'; end if;
  if jsonb_array_length(w.spec) not between 1 and 100 then raise exception '1–100 addım seçin'; end if;
  insert into public.workflow_runs(template_id,branch_id,title,snapshot)
    values(w.id,w.branch_id,w.name,w.spec) returning id into run;
  for step in select value from jsonb_array_elements(w.spec) loop
    current_key := step->>'key';
    if coalesce(length(current_key),0) not between 1 and 40 then raise exception 'Addım identifikatoru yanlışdır'; end if;
    if not exists(select 1 from public.members where id=(step->>'member')::uuid and branch_id=w.branch_id and active)
       or exists(select 1 from jsonb_array_elements_text(jsonb_build_array(step->>'reviewer',step->>'recipient')) m
        where nullif(m,'') is not null and not exists(select 1 from public.members where id=m::uuid and branch_id=w.branch_id and active))
      then raise exception 'Aktiv icraçı və məsulları seçin'; end if;
    if (coalesce((step->>'photo')::boolean,false) or coalesce((step->>'rating')::boolean,false))
       and nullif(step->>'reviewer','') is null then raise exception 'Yoxlayan seçilməlidir'; end if;
    insert into public.tasks(branch_id,run_id,step_key,title,criterion,member_id,reviewer_id,recipient_id,
      duration_minutes,available_at,photo_required,rating_required)
    values(w.branch_id,run,current_key,step->>'title',coalesce(step->>'criterion',''),(step->>'member')::uuid,
      nullif(step->>'reviewer','')::uuid,nullif(step->>'recipient','')::uuid,(step->>'minutes')::int,start_at,
      coalesce((step->>'photo')::boolean,false),coalesce((step->>'rating')::boolean,false));
    for dep in select value from jsonb_array_elements_text(coalesce(step->'after','[]')) loop
      insert into public.task_dependencies(task_id,predecessor_id)
      select next.id,prev.id from public.tasks next cross join public.tasks prev
      where next.run_id=run and prev.run_id=run and next.step_key=current_key and prev.step_key=dep and next.id<>prev.id;
      if not found then raise exception 'Asılılıq əvvəlki addıma aid olmalıdır'; end if;
    end loop;
  end loop;
  return run;
end $$;

create or replace function public.task_action(task uuid, operation text, reason uuid default null,
  minutes int default null, target uuid default null, stars int default null, proof uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; review_ok boolean; worker_ok boolean; manager_ok boolean; ts timestamptz := clock_timestamp();
begin
  select * into t from public.tasks where id=task for update;
  if not found then raise exception 'Tapşırıq əlçatan deyil'; end if;
  worker_ok:=private.owns_member(t.member_id);
  manager_ok:=private.branch_access(t.branch_id,true);
  review_ok:= t.reviewer_id is not null and
    (private.owns_member(t.reviewer_id) or (manager_ok and not worker_ok));
  case operation
    when 'start' then
      if not worker_ok then raise exception 'İcazə yoxdur'; end if;
      if t.state='doing' then return; end if;
      if t.state<>'waiting' or ts<t.available_at or exists(
        select 1 from public.task_dependencies d join public.tasks p on p.id=d.predecessor_id
        where d.task_id=task and p.state<>'done') then raise exception 'Tapşırıq hələ açılmayıb'; end if;
      if not exists(select 1 from public.shifts s where s.member_id=t.member_id
        and s.arrived_at is not null and s.departed_at is null and not exists(
          select 1 from public.breaks b where b.shift_id=s.id and b.ended_at is null))
        then raise exception 'Əvvəlcə növbəyə başlayın və ya fasiləni bitirin'; end if;
      update public.tasks set state='doing',started_at=ts,due_at=ts+make_interval(mins=>t.duration_minutes) where id=task;
    when 'complete' then
      if not worker_ok then raise exception 'İcazə yoxdur'; end if;
      if t.state in ('handoff','review','done') then return; end if;
      if t.state<>'doing' then raise exception 'Tapşırıq icrada deyil'; end if;
      update public.tasks set completed_at=ts,state=case when t.recipient_id is not null then 'handoff'
        when t.reviewer_id is not null then 'review' else 'done' end where id=task;
    when 'receive' then
      if not private.owns_member(t.recipient_id) then raise exception 'Təhvil alan siz deyilsiniz'; end if;
      if t.state in ('review','done') then return; end if;
      if t.state<>'handoff' then raise exception 'Təhvil gözlənilmir'; end if;
      update public.tasks set state=case when t.reviewer_id is not null then 'review' else 'done' end where id=task;
    when 'block' then
      if not worker_ok or t.state<>'doing' or not private.valid_reason(reason,t.branch_id,'obstacle')
        then raise exception 'Maneə səbəbi və aktiv tapşırıq tələb olunur'; end if;
      update public.tasks set state='blocked',reason_id=reason where id=task;
    when 'resume' then
      if not manager_ok or t.state<>'blocked' then raise exception 'İcazə yoxdur'; end if;
      update public.tasks set state='doing',due_at=due_at+(ts-coalesce(
        (select max(created_at) from public.task_events where task_id=task and action='block'),ts))
      where id=task;
    when 'substitute' then
      if not manager_ok or t.state not in ('waiting','doing','blocked') or
        not private.valid_reason(reason,t.branch_id,'substitution') or not exists(
          select 1 from public.members where id=target and branch_id=t.branch_id and active)
        then raise exception 'Əvəzləmə mümkün deyil'; end if;
      update public.tasks set member_id=target,state='waiting',started_at=null,due_at=null,reason_id=null where id=task;
    when 'extend' then
      if not worker_ok or t.state<>'doing' or not private.valid_reason(reason,t.branch_id,'extension')
        or minutes is null or minutes not between 1 and 60 then raise exception 'Sorğu mümkün deyil'; end if;
      insert into public.extension_requests(task_id,minutes,reason_id) values(task,minutes,reason) on conflict do nothing;
      if not found then return; end if;
    when 'approve_time','reject_time' then
      if not manager_ok or t.state<>'doing' then raise exception 'İcazə yoxdur'; end if;
      update public.extension_requests e set decision=operation='approve_time',decided_at=ts
      where e.id=target and e.task_id=task and e.decision is null returning e.minutes into minutes;
      if not found then raise exception 'Açıq sorğu yoxdur'; end if;
      if operation='approve_time' then
        update public.tasks set due_at=greatest(due_at,ts)+make_interval(mins=>minutes) where id=task;
      end if;
    when 'approve','rework' then
      if not review_ok or t.state<>'review' then raise exception 'Yoxlama icazəsi yoxdur'; end if;
      if t.rating_required and stars is null then raise exception 'Ulduz seçin'; end if;
      if t.photo_required and proof is null then raise exception 'Foto tələb olunur'; end if;
      if proof is not null and not exists(select 1 from public.proofs p join storage.objects o
        on o.bucket_id='task-proofs' and o.name=p.object_path where p.id=proof and p.task_id=task
        and p.uploaded_by=auth.uid() and p.expires_at>ts and p.deleted_at is null)
        then raise exception 'Yüklənmiş foto tapılmadı'; end if;
      if operation='rework' and not private.valid_reason(reason,t.branch_id,'rework') then raise exception 'Düzəliş səbəbini seçin'; end if;
      insert into public.reviews(task_id,reviewer_user_id,accepted,rating,reason_id,proof_id)
        values(task,auth.uid(),operation='approve',stars,case when operation='rework' then reason end,proof);
      if operation='approve' then update public.tasks set state='done' where id=task;
      else update public.tasks set state='waiting',started_at=null,due_at=null,completed_at=null,reason_id=reason where id=task;
      end if;
    else raise exception 'Naməlum əməliyyat';
  end case;
  insert into public.task_events(task_id,actor,action,details,created_at)
    values(task,auth.uid(),operation,jsonb_build_object('reason',reason,'target',target,
      'previous_member',t.member_id,'minutes',minutes,'prior_start',t.started_at,
      'prior_due',t.due_at,'prior_completion',t.completed_at),ts);
end $$;

create or replace function private.task_read(task uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.tasks t where t.id=task and
    (private.branch_access(t.branch_id,true) or private.owns_member(t.member_id)
    or private.owns_member(t.recipient_id) or private.owns_member(t.reviewer_id)))
$$;
create or replace function public.reserve_proof(task uuid) returns public.proofs
language plpgsql security definer set search_path='' as $$
declare t public.tasks; attachment public.proofs; key uuid:=gen_random_uuid();
begin
  select * into t from public.tasks where id=task for update;
  if not found or t.state<>'review' or t.reviewer_id is null or not (
    private.owns_member(t.reviewer_id) or
    (private.branch_access(t.branch_id,true) and not private.owns_member(t.member_id)))
    then raise exception 'Foto yükləmək icazəsi yoxdur'; end if;
  if (select count(*) from public.proofs where task_id=task and uploaded_by=auth.uid()
      and created_at>now()-interval '1 hour')>=10 then raise exception 'Foto cəhd limiti'; end if;
  insert into public.proofs(id,task_id,uploaded_by,object_path)
    values(key,task,auth.uid(),t.branch_id::text||'/'||key::text||'.jpg') returning * into attachment;
  return attachment;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('task-proofs','task-proofs',false,450000,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=450000,allowed_mime_types=array['image/jpeg'];
create or replace function private.proof_access(object_name text, upload boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.proofs p join public.tasks t on t.id=p.task_id
    where p.object_path=object_name and p.deleted_at is null and p.expires_at>now() and
    (case when upload then p.uploaded_by=auth.uid() and t.state='review' and
      (private.owns_member(t.reviewer_id) or (private.branch_access(t.branch_id,true) and not private.owns_member(t.member_id)))
      else private.task_read(t.id) end))
$$;
drop policy if exists vo_proof_insert on storage.objects;
create policy vo_proof_insert on storage.objects for insert to authenticated
with check(bucket_id='task-proofs' and private.proof_access(name,true));
drop policy if exists vo_proof_read on storage.objects;
create policy vo_proof_read on storage.objects for select to authenticated
using(bucket_id='task-proofs' and private.proof_access(name,false));

create or replace function public.feedback_form(ticket uuid) returns table(branch_name text, reasons jsonb)
language sql stable security definer set search_path='' as $$
  select b.name, coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label))
    from public.reasons r where r.branch_id=b.id and r.category='feedback' and r.active),'[]'::jsonb)
  from public.feedback_tickets t join public.branches b on b.id=t.branch_id
  join public.companies c on c.id=b.company_id where c.active and t.id=ticket and t.used_at is null and t.expires_at>now()
$$;
create or replace function public.submit_feedback(ticket uuid, answer text, reason uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  update public.feedback_tickets t set used_at=now() where t.id=ticket and t.used_at is null and t.expires_at>now()
    and exists(select 1 from public.branches br join public.companies c on c.id=br.company_id
      where br.id=t.branch_id and c.active)
    returning t.branch_id into b;
  if not found then raise exception 'Rəy keçidinin vaxtı keçib'; end if;
  if reason is not null and (answer<>'no' or not private.valid_reason(reason,b,'feedback'))
    then raise exception 'Səbəb yanlışdır'; end if;
  insert into public.feedback(branch_id,response,reason_id) values(b,answer,reason);
end $$;
create or replace function public.issue_feedback_ticket(branch uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare ticket uuid;
begin
  if not private.branch_access(branch,true) then raise exception 'İcazə yoxdur'; end if;
  insert into public.feedback_tickets(branch_id) values(branch) returning id into ticket;
  return ticket;
end $$;

do $$
declare t text;
begin
  foreach t in array array['companies','branches','departments','members','reasons','shifts','breaks','workflow_templates',
    'workflow_runs','tasks','task_dependencies','task_events','extension_requests','proofs','reviews','feedback',
    'feedback_tickets','audit_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('drop policy if exists vo_read on public.%I',t);
    execute format('drop policy if exists vo_insert on public.%I',t);
    execute format('drop policy if exists vo_change on public.%I',t);
  end loop;
end $$;
create policy vo_read on public.companies for select to authenticated
  using(public.is_platform_admin() or private.company_access(id));
create policy vo_read on public.branches for select to authenticated using(private.company_access(company_id,true) or private.branch_access(id));
create policy vo_read on public.departments for select to authenticated using(private.branch_access(branch_id));
create policy vo_read on public.members for select to authenticated using(
  private.owns_member(id) or private.company_access(company_id,true) or private.branch_access(branch_id,true));
create policy vo_read on public.reasons for select to authenticated using(private.branch_access(branch_id));
create policy vo_read on public.shifts for select to authenticated using(private.branch_access(branch_id,true) or private.owns_member(member_id));
create policy vo_read on public.breaks for select to authenticated using(exists(select 1 from public.shifts where id=shift_id));
create policy vo_read on public.workflow_templates for select to authenticated using(private.branch_access(branch_id,true));
create policy vo_read on public.workflow_runs for select to authenticated using(private.branch_access(branch_id,true));
create policy vo_read on public.tasks for select to authenticated using(private.task_read(id));
create policy vo_read on public.task_dependencies for select to authenticated using(private.task_read(task_id));
create policy vo_read on public.task_events for select to authenticated using(private.task_read(task_id));
create policy vo_read on public.extension_requests for select to authenticated using(private.task_read(task_id));
create policy vo_read on public.proofs for select to authenticated using(private.task_read(task_id));
create policy vo_read on public.reviews for select to authenticated using(private.task_read(task_id));
create policy vo_read on public.feedback for select to authenticated using(private.branch_access(branch_id,true));
create policy vo_read on public.audit_events for select to authenticated using(
  private.branch_access(nullif(coalesce(after_data,before_data)->>'branch_id','')::uuid,true)
  or private.company_access(nullif(coalesce(after_data,before_data)->>'company_id','')::uuid,true));

grant insert(name),update(name,active) on public.companies to authenticated;
create policy vo_insert on public.companies for insert to authenticated with check(public.is_platform_admin());
create policy vo_change on public.companies for update to authenticated
using(public.is_platform_admin()) with check(public.is_platform_admin());
grant insert(company_id,name,timezone) on public.branches to authenticated;
create policy vo_insert on public.branches for insert to authenticated with check(private.company_access(company_id,true));
grant insert(branch_id,name) on public.departments to authenticated;
grant insert(branch_id,category,label),update(label,active) on public.reasons to authenticated;
grant insert(branch_id,name,spec),update(name,spec) on public.workflow_templates to authenticated;
grant insert(branch_id,member_id,planned_start,planned_end,planned_break_start,planned_break_end,on_leave) on public.shifts to authenticated;
grant update(on_leave,planned_break_start,planned_break_end) on public.shifts to authenticated;
do $$
declare t text;
begin
  foreach t in array array['departments','reasons','workflow_templates','shifts'] loop
    execute format('create policy vo_insert on public.%I for insert to authenticated with check(private.branch_access(branch_id,true))',t);
  end loop;
end $$;
create policy vo_change on public.reasons for update to authenticated
  using(private.branch_access(branch_id,true)) with check(private.branch_access(branch_id,true));
create policy vo_change on public.workflow_templates for update to authenticated
  using(private.branch_access(branch_id,true)) with check(private.branch_access(branch_id,true));
create policy vo_change on public.shifts for update to authenticated
  using(private.branch_access(branch_id,true) and arrived_at is null)
  with check(private.branch_access(branch_id,true) and arrived_at is null);

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
do $$
declare signature text;
begin
  foreach signature in array array['is_platform_admin()','can_provision(uuid,uuid,text)',
   'set_member_active(uuid,boolean)','shift_action(uuid,text,uuid)','launch_workflow(uuid,timestamptz)',
   'task_action(uuid,text,uuid,int,uuid,int,uuid)','reserve_proof(uuid)','issue_feedback_ticket(uuid)'] loop
    execute 'revoke execute on function public.'||signature||' from public, anon';
    execute 'grant execute on function public.'||signature||' to authenticated';
  end loop;
end $$;
revoke execute on function public.feedback_form(uuid),public.submit_feedback(uuid,text,uuid) from public;
grant execute on function public.feedback_form(uuid),public.submit_feedback(uuid,text,uuid) to anon,authenticated;
grant all on public.members,public.proofs to service_role;
grant select on public.companies,public.branches to service_role;

do $$
declare t text;
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach t in array array['shifts','tasks'] loop
      if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
        and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I',t);
      end if;
    end loop;
  end if;
end $$;

commit;
