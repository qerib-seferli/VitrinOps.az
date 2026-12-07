begin;

create table if not exists public.store_handoffs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks,
  branch_id uuid not null references public.branches,
  sender_id uuid not null references public.members,
  recipient_id uuid not null references public.members,
  send_event bigint unique not null references public.task_events,
  receive_event bigint unique references public.task_events,
  kind text not null check (kind in ('stock','invoice','department','cash','general')),
  sender_checks jsonb not null,
  receiver_result text check (receiver_result in ('accepted','accepted_with_issue')),
  sent_at timestamptz not null,
  received_at timestamptz
);
alter table public.store_handoffs enable row level security;
revoke all on public.store_handoffs from public,anon,authenticated;
grant select on public.store_handoffs to authenticated;
drop policy if exists vo_handoff_read on public.store_handoffs;
create policy vo_handoff_read on public.store_handoffs for select to authenticated
using(private.task_read(task_id));

create or replace function public.confirm_handoff(
  task uuid, operation text, outcome text, kind text default null, checks jsonb default null
)
returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; event public.task_events;
begin
  select * into t from public.tasks where id=task for update;
  if not found or t.recipient_id is null then raise exception 'Təhvil mövcud deyil'; end if;
  if operation='complete' then
    if not private.owns_member(t.member_id) then raise exception 'İcazə yoxdur'; end if;
    if t.state<>'doing' then perform public.store_task_confirm(task,operation,outcome);return; end if;
    if kind is null or kind not in ('stock','invoice','department','cash','general')
      or jsonb_typeof(checks) is distinct from 'object'
      or jsonb_typeof(checks->'contents_checked') is distinct from 'boolean'
      or jsonb_typeof(checks->'pending_items') is distinct from 'boolean'
      then raise exception 'Təhvil növünü və yoxlama siyahısını seçin'; end if;
    perform public.store_task_confirm(task,operation,outcome);
    select * into event from public.task_events e where e.task_id=task and e.action=operation order by e.id desc limit 1;
    insert into public.store_handoffs(task_id,branch_id,sender_id,recipient_id,send_event,kind,sender_checks,sent_at)
    values(task,t.branch_id,t.member_id,t.recipient_id,event.id,kind,checks,event.created_at);
  elsif operation='receive' then
    if not private.owns_member(t.recipient_id) then raise exception 'İcazə yoxdur'; end if;
    if t.state<>'handoff' then perform public.store_task_confirm(task,operation,outcome);return; end if;
    perform public.store_task_confirm(task,operation,outcome);
    select * into event from public.task_events e where e.task_id=task and e.action=operation order by e.id desc limit 1;
    update public.store_handoffs h set receive_event=event.id, receiver_result=outcome, received_at=event.created_at
    where h.id=(select x.id from public.store_handoffs x where x.task_id=task and x.receive_event is null
      order by x.sent_at desc limit 1);
  else
    raise exception 'Naməlum təhvil əməliyyatı';
  end if;
end $$;

create table if not exists public.review_appeals (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.reviews,
  task_id uuid not null references public.tasks,
  branch_id uuid not null references public.branches,
  member_id uuid not null references public.members,
  reason_id uuid not null references public.reasons,
  status text not null default 'pending' check(status in ('pending','upheld','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users
);
alter table public.review_appeals enable row level security;
revoke all on public.review_appeals from public,anon,authenticated;
grant select on public.review_appeals to authenticated;
drop policy if exists vo_appeal_read on public.review_appeals;
create policy vo_appeal_read on public.review_appeals for select to authenticated
using(private.owns_member(member_id) or private.branch_access(branch_id,true));

create or replace function public.submit_review_appeal(review uuid, reason uuid)
returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; rv public.reviews; executor uuid;
begin
  select * into rv from public.reviews where id=review;
  if not found then raise exception 'Yoxlama tapılmadı'; end if;
  select * into t from public.tasks where id=rv.task_id;
  select nullif(e.details->>'previous_member','')::uuid into executor
    from public.task_events e where e.task_id=t.id and e.action='complete'
      and e.created_at<=rv.created_at order by e.id desc limit 1;
  executor:=coalesce(executor,t.member_id);
  if not private.owns_member(executor) or not private.valid_reason(reason,t.branch_id,'appeal')
    then raise exception 'Etiraz üçün icazə və hazır səbəb tələb olunur'; end if;
  insert into public.review_appeals(review_id,task_id,branch_id,member_id,reason_id)
    values(review,t.id,t.branch_id,executor,reason) on conflict(review_id) do nothing;
end $$;
create or replace function public.decide_review_appeal(appeal uuid, accepted boolean)
returns void language plpgsql security definer set search_path='' as $$
declare a public.review_appeals; reviewer uuid;
begin
  select * into a from public.review_appeals where id=appeal for update;
  if not found or not private.manage_structure(a.branch_id) or private.owns_member(a.member_id) or accepted is null
    then raise exception 'Etirazı həll etmək icazəniz yoxdur'; end if;
  select reviewer_user_id into reviewer from public.reviews where id=a.review_id;
  if reviewer=auth.uid() then raise exception 'Yoxlayan şəxs öz yoxlamasına etirazı həll edə bilməz'; end if;
  if a.status<>'pending' then return; end if;
  update public.review_appeals set status=case when accepted then 'upheld' else 'rejected' end,
    decided_at=now(),decided_by=auth.uid() where id=appeal;
end $$;

drop trigger if exists vo_audit on public.store_handoffs;
create trigger vo_audit after insert or update on public.store_handoffs
for each row execute function private.audit_change();
drop trigger if exists vo_audit on public.review_appeals;
create trigger vo_audit after insert or update on public.review_appeals
for each row execute function private.audit_change();

revoke execute on function public.confirm_handoff(uuid,text,text,text,jsonb),
  public.submit_review_appeal(uuid,uuid),public.decide_review_appeal(uuid,boolean) from public,anon;
grant execute on function public.confirm_handoff(uuid,text,text,text,jsonb),
  public.submit_review_appeal(uuid,uuid),public.decide_review_appeal(uuid,boolean) to authenticated;
create table if not exists public.feedback_cases (
  feedback_id uuid primary key references public.feedback,
  branch_id uuid not null references public.branches,
  assigned_member uuid,
  status text not null default 'open' check(status in ('open','assigned','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key(assigned_member,branch_id) references public.members(id,branch_id)
);
alter table public.feedback_cases enable row level security;
revoke all on public.feedback_cases from public,anon,authenticated;
grant select on public.feedback_cases to authenticated;
drop policy if exists vo_feedback_case_read on public.feedback_cases;
create policy vo_feedback_case_read on public.feedback_cases for select to authenticated
using(private.branch_access(branch_id,true));
create or replace function private.open_feedback_case() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  if new.response='no' then
    insert into public.feedback_cases(feedback_id,branch_id,created_at) values(new.id,new.branch_id,new.created_at)
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function private.open_feedback_case() from public,anon;
drop trigger if exists vo_feedback_case on public.feedback;
create trigger vo_feedback_case after insert on public.feedback for each row execute function private.open_feedback_case();
insert into public.feedback_cases(feedback_id,branch_id,created_at)
select id,branch_id,created_at from public.feedback where response='no' on conflict do nothing;

create or replace function public.update_feedback_case(feedback uuid, assignee uuid default null, resolved boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare f public.feedback_cases;
begin
  select * into f from public.feedback_cases where feedback_id=feedback for update;
  if not found or not private.branch_access(f.branch_id,true) then raise exception 'İcazə yoxdur'; end if;
  if f.status='resolved' then return; end if;
  if resolved then
    update public.feedback_cases set status='resolved',resolved_at=now() where feedback_id=feedback;
  else
    if not exists(select 1 from public.members m where m.id=assignee and m.branch_id=f.branch_id
      and m.active and m.archived_at is null) then raise exception 'Aktiv əməkdaşı seçin'; end if;
    update public.feedback_cases set status='assigned',assigned_member=assignee where feedback_id=feedback;
  end if;
  insert into public.audit_events(actor,table_name,action,after_data) values(auth.uid(),'feedback_cases','UPDATE',
    jsonb_build_object('branch_id',f.branch_id,'feedback_id',feedback,'assignee',assignee,'resolved',resolved));
end $$;
revoke execute on function public.update_feedback_case(uuid,uuid,boolean) from public,anon;
grant execute on function public.update_feedback_case(uuid,uuid,boolean) to authenticated;
create table if not exists public.bonus_rules (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches,
  min_tasks int not null check(min_tasks between 1 and 10000),
  min_on_time int not null check(min_on_time between 0 and 100),
  created_at timestamptz not null default now()
);
create table if not exists public.bonus_decisions (
  rule_id uuid not null references public.bonus_rules,
  member_id uuid not null references public.members,
  period_start date not null,
  period_end date not null,
  approved boolean not null,
  completed bigint not null,
  on_time bigint not null,
  decided_at timestamptz not null default now(),
  decided_by uuid not null references auth.users,
  primary key(rule_id,member_id,period_start,period_end)
);
alter table public.bonus_rules enable row level security;
alter table public.bonus_decisions enable row level security;
revoke all on public.bonus_rules,public.bonus_decisions from public,anon,authenticated;
grant select on public.bonus_rules,public.bonus_decisions to authenticated;
drop policy if exists vo_bonus_rule_read on public.bonus_rules;
create policy vo_bonus_rule_read on public.bonus_rules for select to authenticated using(private.branch_access(branch_id,true));
drop policy if exists vo_bonus_decision_read on public.bonus_decisions;
create policy vo_bonus_decision_read on public.bonus_decisions for select to authenticated using(
  exists(select 1 from public.bonus_rules r where r.id=rule_id and private.branch_access(r.branch_id,true)));

create or replace function public.create_bonus_rule(branch uuid,min_tasks int,min_on_time int)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not private.manage_structure(branch) then raise exception 'Bonus qaydası üçün admin icazəsi lazımdır'; end if;
  insert into public.bonus_rules(branch_id,min_tasks,min_on_time) values(branch,min_tasks,min_on_time) returning id into result;
  return result;
end $$;

create or replace function public.store_bonus_candidates(rule uuid, start_day date, end_day date)
returns table(member_id uuid, completed bigint, on_time bigint, eligible boolean, decision boolean)
language sql stable security definer set search_path='' as $$
  select m.id, count(t.id), count(t.id) filter(where t.completed_at<=t.due_at),
    count(t.id)>=r.min_tasks and count(t.id) filter(where t.completed_at<=t.due_at)*100>=r.min_on_time*count(t.id),
    d.approved
  from public.bonus_rules r join public.members m on m.branch_id=r.branch_id
  join public.branches b on b.id=r.branch_id
  left join public.tasks t on t.member_id=m.id and t.state='done' and t.due_at is not null
    and t.completed_at >= (start_day::timestamp at time zone b.timezone)
    and t.completed_at < ((end_day+1)::timestamp at time zone b.timezone)
  left join public.bonus_decisions d on d.rule_id=r.id and d.member_id=m.id
    and d.period_start=start_day and d.period_end=end_day
  where r.id=rule and end_day>=start_day and end_day-start_day<=366 and private.branch_access(r.branch_id,true)
  group by m.id,r.min_tasks,r.min_on_time,d.approved order by m.id
$$;
create or replace function public.decide_bonus(rule uuid, employee uuid, start_day date,end_day date, approve boolean)
returns void language plpgsql security definer set search_path='' as $$
declare r public.bonus_rules; c record;
begin
  select * into r from public.bonus_rules where id=rule;
  if not found or not private.manage_structure(r.branch_id) or private.owns_member(employee) or approve is null
    then raise exception 'Bonus qərarı üçün admin icazəsi lazımdır'; end if;
  if exists(select 1 from public.bonus_decisions d where d.rule_id=rule and d.member_id=employee
    and d.period_start=start_day and d.period_end=end_day) then return; end if;
  select * into c from public.store_bonus_candidates(rule,start_day,end_day) x where x.member_id=employee;
  if not found or not c.eligible then raise exception 'Əməkdaş seçilən meyarlara uyğun deyil'; end if;
  insert into public.bonus_decisions(rule_id,member_id,period_start,period_end,approved,completed,on_time,decided_by)
  values(rule,employee,start_day,end_day,approve,c.completed,c.on_time,auth.uid()) on conflict do nothing;
end $$;
revoke execute on function public.create_bonus_rule(uuid,int,int),public.store_bonus_candidates(uuid,date,date),
  public.decide_bonus(uuid,uuid,date,date,boolean) from public,anon;
grant execute on function public.create_bonus_rule(uuid,int,int),public.store_bonus_candidates(uuid,date,date),
  public.decide_bonus(uuid,uuid,date,date,boolean) to authenticated;
create table if not exists public.company_job_titles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies,
  name text not null check (length(trim(name)) between 1 and 120),
  active boolean not null default true
);
create unique index if not exists vo_company_job_title_name
  on public.company_job_titles(company_id,lower(regexp_replace(trim(name),'[[:space:]]+',' ','g')));
alter table public.company_job_titles enable row level security;
revoke all on public.company_job_titles from public,anon,authenticated;
grant select,insert(company_id,name),update(name,active) on public.company_job_titles to authenticated;
drop policy if exists vo_company_job_title_read on public.company_job_titles;
drop policy if exists vo_company_job_title_insert on public.company_job_titles;
drop policy if exists vo_company_job_title_update on public.company_job_titles;
create policy vo_company_job_title_read on public.company_job_titles for select to authenticated
  using(private.company_access(company_id) and (active or private.company_access(company_id,true)));
create policy vo_company_job_title_insert on public.company_job_titles for insert to authenticated
  with check(private.company_access(company_id,true));
create policy vo_company_job_title_update on public.company_job_titles for update to authenticated
  using(private.company_access(company_id,true)) with check(private.company_access(company_id,true));
drop trigger if exists vo_audit on public.company_job_titles;
create trigger vo_audit after insert or update on public.company_job_titles
for each row execute function private.audit_change();
commit;
