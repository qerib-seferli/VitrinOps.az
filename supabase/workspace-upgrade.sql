begin;

create table if not exists public.shift_handoffs (
  shift_id uuid primary key,
  branch_id uuid not null,
  sender_id uuid not null,
  recipient_id uuid not null,
  sent_at timestamptz not null default now(),
  accepted_at timestamptz,
  note text not null default '' check (length(note)<=160),
  foreign key (shift_id,branch_id) references public.shifts(id,branch_id),
  foreign key (sender_id,branch_id) references public.members(id,branch_id),
  foreign key (recipient_id,branch_id) references public.members(id,branch_id),
  check (sender_id<>recipient_id)
);

alter table public.shift_handoffs enable row level security;
revoke all on public.shift_handoffs from public,anon,authenticated;
grant select on public.shift_handoffs to authenticated;
drop policy if exists shift_handoff_read on public.shift_handoffs;
create policy shift_handoff_read on public.shift_handoffs for select to authenticated using (
  private.owns_member(sender_id) or private.owns_member(recipient_id) or private.branch_access(branch_id,true)
);

create or replace function public.send_shift_handoff(shift uuid, recipient uuid, note text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts;
begin
  select * into s from public.shifts where id=shift for update;
  if not found or not private.owns_member(s.member_id) or s.arrived_at is null or s.departed_at is not null then
    raise exception 'Aktiv növbə tapılmadı';
  end if;
  if recipient is null then
    delete from public.shift_handoffs where shift_id=shift and accepted_at is null;
    if not found then raise exception 'Ləğv edilə bilən təhvil yoxdur'; end if;
    return;
  end if;
  if recipient=s.member_id or not exists (
    select 1 from public.members m where m.id=recipient and m.branch_id=s.branch_id
      and m.active and m.archived_at is null
  ) then
    raise exception 'Təhvil alan əməkdaşı yoxlayın';
  end if;
  insert into public.shift_handoffs(shift_id,branch_id,sender_id,recipient_id,note)
    values(s.id,s.branch_id,s.member_id,recipient,trim(coalesce(note,'')))
    on conflict (shift_id) do update set recipient_id=excluded.recipient_id,note=excluded.note,
      sent_at=now() where public.shift_handoffs.accepted_at is null;
  if not found then raise exception 'Növbə artıq təhvil alınıb'; end if;
end $$;

create or replace function public.accept_shift_handoff(shift uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.shifts where id=shift for update;
  update public.shift_handoffs set accepted_at=coalesce(accepted_at,now())
    where shift_id=shift and private.owns_member(recipient_id);
  if not found then raise exception 'Təhvil sorğusu əlçatan deyil'; end if;
end $$;

create or replace function private.check_shift_handoff()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.departed_at is null and new.departed_at is not null and exists (
    select 1 from public.shift_handoffs where shift_id=new.id and accepted_at is null
  ) then raise exception 'Növbə təhvilinin təsdiqi gözlənilir'; end if;
  return new;
end $$;

drop trigger if exists check_shift_handoff on public.shifts;
create trigger check_shift_handoff before update of departed_at on public.shifts
  for each row execute function private.check_shift_handoff();

revoke execute on function private.check_shift_handoff() from public,anon,authenticated;
revoke execute on function public.send_shift_handoff(uuid,uuid,text),public.accept_shift_handoff(uuid) from public,anon;
grant execute on function public.send_shift_handoff(uuid,uuid,text),public.accept_shift_handoff(uuid) to authenticated;

create or replace function public.shift_handoff_people(branch uuid)
returns table(id uuid, full_name text)
language sql stable security definer set search_path='' as $$
  select m.id,m.full_name from public.members m
  where m.branch_id=branch and m.active and m.archived_at is null
    and private.branch_access(branch)
  order by m.full_name,m.id
$$;
revoke execute on function public.shift_handoff_people(uuid) from public,anon;
grant execute on function public.shift_handoff_people(uuid) to authenticated;

alter table public.kiosk_devices add column if not exists idle_minutes smallint not null default 2
  check(idle_minutes between 1 and 5);

create or replace function public.kiosk_idle_minutes(device uuid, device_secret text)
returns integer language sql stable security definer set search_path='' as $$
  select d.idle_minutes::integer from public.kiosk_devices d
  where d.id=device and d.branch_id=private.kiosk_branch(device,device_secret)
$$;
create or replace function public.set_kiosk_idle_minutes(device uuid, minutes integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.kiosk_devices d set idle_minutes=minutes
    where d.id=device and d.active and private.manage_structure(d.branch_id);
  if not found then raise exception 'Cihaz əlçatan deyil'; end if;
end $$;
revoke execute on function public.kiosk_idle_minutes(uuid,text),public.set_kiosk_idle_minutes(uuid,integer) from public,anon;
grant execute on function public.kiosk_idle_minutes(uuid,text) to anon,authenticated;
grant execute on function public.set_kiosk_idle_minutes(uuid,integer) to authenticated;

commit;
