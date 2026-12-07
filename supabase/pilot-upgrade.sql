begin;

create table if not exists private.published_plans (
  id uuid primary key,
  branch_id uuid not null references public.branches,
  actor uuid not null references auth.users,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
revoke all on private.published_plans from public,anon,authenticated;

-- Serialize shifts for each employee, including concurrent requests from the old UI.
create or replace function private.prevent_shift_overlap() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.on_leave then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('vo-shift:'||new.member_id::text,0));
  if exists(select 1 from public.shifts s where s.member_id=new.member_id and s.id<>new.id
       and not s.on_leave and s.planned_start<new.planned_end and s.planned_end>new.planned_start)
    then raise exception 'Əməkdaşın bu vaxtda başqa növbəsi var'; end if;
  return new;
end $$;
drop trigger if exists vo_shift_overlap on public.shifts;
create trigger vo_shift_overlap before insert or update of member_id,planned_start,planned_end,on_leave
  on public.shifts for each row execute function private.prevent_shift_overlap();

create or replace function public.publish_store_plan(plan uuid, branch uuid, entries jsonb,
  template uuid default null, start_at timestamptz default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare e jsonb; existing private.published_plans; payload jsonb; branch_company uuid;
begin
  if not private.branch_access(branch,true) then raise exception 'İcazə yoxdur'; end if;
  if plan is null or jsonb_typeof(entries) is distinct from 'array' then raise exception 'Plan məlumatı yanlışdır'; end if;
  if jsonb_array_length(entries)>100 or (jsonb_array_length(entries)=0 and template is null)
    then raise exception 'Növbə seçin və ya iş şablonu əlavə edin'; end if;
  if (template is null) <> (start_at is null) then raise exception 'İş zəncirinin vaxtını seçin'; end if;
  if template is not null and not exists(select 1 from public.workflow_templates w where w.id=template and w.branch_id=branch)
    then raise exception 'Şablon bu filiala aid deyil'; end if;
  select company_id into branch_company from public.branches b where b.id=branch;
  payload:=jsonb_build_object('entries',entries,'template',template,'start_at',start_at);
  perform pg_advisory_xact_lock(hashtextextended('vo-plan:'||plan::text,0));
  select * into existing from private.published_plans p where p.id=plan;
  if found then
    if existing.branch_id<>branch or existing.actor<>auth.uid() or existing.payload<>payload then
      raise exception 'Planın identifikatoru başqa əməliyyata aiddir';
    end if;
    return plan;
  end if;
  insert into private.published_plans(id,branch_id,actor,payload) values(plan,branch,auth.uid(),payload);
  if template is not null then
    perform pg_advisory_xact_lock(hashtextextended('vo-template:'||template::text,0));
    if exists(select 1 from private.published_plans p where p.id<>plan and p.branch_id=branch
      and p.payload->'template'=to_jsonb(template) and (p.payload->>'start_at')::timestamptz=start_at)
      then raise exception 'Bu şablon həmin vaxta artıq dərc edilib'; end if;
  end if;
  -- Acquire employee locks in UUID order to avoid opposite-order batch deadlocks.
  for e in select value from jsonb_array_elements(entries) order by value->>'member' loop
    if not exists(select 1 from public.members m where m.id=(e->>'member')::uuid
      and m.branch_id=branch and m.active and m.archived_at is null)
      then raise exception 'Filialın aktiv əməkdaşını seçin'; end if;
    insert into public.shifts(branch_id,member_id,planned_start,planned_end,planned_break_start,planned_break_end,on_leave)
    values(branch,(e->>'member')::uuid,(e->>'start')::timestamptz,(e->>'end')::timestamptz,
      (e->>'break_start')::timestamptz,(e->>'break_end')::timestamptz,coalesce((e->>'leave')::boolean,false));
  end loop;
  if template is not null then perform public.launch_workflow(template,start_at); end if;
  insert into public.audit_events(actor,table_name,action,after_data)
    values(auth.uid(),'published_plans','INSERT',jsonb_build_object('id',plan,'branch_id',branch,
      'company_id',branch_company,'shift_count',jsonb_array_length(entries),'template',template));
  return plan;
end $$;

create or replace function public.store_task_confirm(task uuid, operation text, outcome text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; expected text[];
begin
  select * into t from public.tasks where id=task for update;
  if not found or operation not in ('complete','receive') then raise exception 'Əməliyyat mümkün deyil'; end if;
  if operation='complete' then
    if not private.owns_member(t.member_id) then raise exception 'İcazə yoxdur'; end if;
    expected:=array['completed','partial'];
    if t.state<>'doing' then perform public.task_action(task,operation); return; end if;
    if t.recipient_id is null and outcome<>'completed' then raise exception 'Bu işdə təhvil nəzərdə tutulmayıb'; end if;
  else
    if not private.owns_member(t.recipient_id) then raise exception 'İcazə yoxdur'; end if;
    expected:=array['accepted','accepted_with_issue'];
    if t.state<>'handoff' then perform public.task_action(task,operation); return; end if;
  end if;
  if outcome is null or not outcome=any(expected) then raise exception 'Nəticəni seçin'; end if;
  perform public.task_action(task,operation);
  update public.task_events set details=details||jsonb_build_object('outcome',outcome)
    where id=(select max(id) from public.task_events e where e.task_id=task and e.action=operation);
end $$;

revoke execute on function private.prevent_shift_overlap() from public,anon;
revoke execute on function public.publish_store_plan(uuid,uuid,jsonb,uuid,timestamptz),
  public.store_task_confirm(uuid,text,text) from public,anon;
grant execute on function public.publish_store_plan(uuid,uuid,jsonb,uuid,timestamptz),
  public.store_task_confirm(uuid,text,text) to authenticated;
create or replace function public.store_task_availability(task_ids uuid[])
returns table(task_id uuid, waiting_on int)
language sql stable security definer set search_path='' as $$
  select t.id, (
    select count(*)::int from public.task_dependencies d join public.tasks prior on prior.id=d.predecessor_id
    where d.task_id=t.id and prior.state<>'done'
  )
  from public.tasks t where t.id=any(task_ids) and t.state='waiting' and private.task_read(t.id)
$$;
revoke execute on function public.store_task_availability(uuid[]) from public,anon;
grant execute on function public.store_task_availability(uuid[]) to authenticated;
create or replace function public.store_branch_comparison(
  period_start timestamptz default null, period_end timestamptz default null
)
returns table(branch_id uuid, company_name text, branch_name text,
  planned bigint, arrived bigint, late bigint, completed bigint, due_tasks bigint, on_time bigint)
language sql stable security definer set search_path='' as $$
  select b.id,c.name,b.name,s.planned,s.arrived,s.late,t.completed,t.due_tasks,t.on_time
  from public.branches b join public.companies c on c.id=b.company_id
  cross join lateral (
    select count(*) as planned, count(*) filter(where sh.arrived_at is not null) as arrived,
      count(*) filter(where sh.arrived_at>sh.planned_start) as late
    from public.shifts sh where sh.branch_id=b.id and not sh.on_leave and sh.planned_start<=now()
      and (period_start is null or sh.planned_start>=period_start)
      and (period_end is null or sh.planned_start<period_end)
  ) s
  cross join lateral (
    select count(*) filter(where w.state='done') as completed,count(*) as due_tasks,
      count(*) filter(where w.state='done' and w.completed_at<=w.due_at) as on_time
    from public.tasks w where w.branch_id=b.id and w.available_at<=now()
      and (period_start is null or w.available_at>=period_start)
      and (period_end is null or w.available_at<period_end)
  ) t
  where private.company_access(c.id,true) order by c.name,b.name
$$;
revoke execute on function public.store_branch_comparison(timestamptz,timestamptz) from public,anon;
grant execute on function public.store_branch_comparison(timestamptz,timestamptz) to authenticated;
commit;
