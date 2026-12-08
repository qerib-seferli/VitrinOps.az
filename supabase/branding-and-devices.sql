begin;

alter table public.branches add column if not exists logo_version uuid;
create table if not exists private.branch_logos (
  branch_id uuid primary key references public.branches(id) on delete cascade,
  image text not null check (length(image)<=135000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);
revoke all on private.branch_logos from public,anon,authenticated;

create or replace function public.set_branch_logo(branch uuid, image_data text)
returns uuid language plpgsql security definer set search_path='' as $$
declare version uuid := gen_random_uuid();
begin
  if not public.is_platform_admin() then raise exception 'Platforma admini icazəsi lazımdır'; end if;
  update public.branches set logo_version=version where id=branch and archived_at is null;
  if not found then raise exception 'Filial tapılmadı'; end if;
  insert into private.branch_logos(branch_id,image) values(branch,image_data)
  on conflict(branch_id) do update set image=excluded.image;
  return version;
end $$;

create or replace function public.get_branch_logo(branch uuid, version uuid)
returns text language sql stable security definer set search_path='' as $$
  select l.image from private.branch_logos l join public.branches b on b.id=l.branch_id
  where b.id=branch and b.logo_version=version and b.archived_at is null and (
    public.is_platform_admin() or private.branch_access(b.id) or private.company_access(b.company_id,true)
  )
$$;

alter table private.kiosk_keys add column if not exists copy_secret text
  check (copy_secret is null or copy_secret ~ '^[a-f0-9]{64}$');
alter table public.kiosk_devices add column if not exists archived_at timestamptz;
drop policy if exists vo_kiosk_read on public.kiosk_devices;
create policy vo_kiosk_read on public.kiosk_devices for select to authenticated
  using(archived_at is null and private.manage_structure(branch_id));

create or replace function public.create_kiosk(branch uuid, device_name text, device_secret text)
returns uuid language plpgsql security definer set search_path='' as $$
declare device uuid;
begin
  if not private.manage_structure(branch) then raise exception 'Cihazı yalnız filial və ya şirkət admini qoşa bilər'; end if;
  if device_secret is null or device_secret !~ '^[a-f0-9]{64}$' then raise exception 'Cihaz açarı yanlışdır'; end if;
  insert into public.kiosk_devices(branch_id,name) values(branch,trim(device_name)) returning id into device;
  insert into private.kiosk_keys(device_id,secret_digest,copy_secret)
  values(device,sha256(convert_to(device_secret,'UTF8')),device_secret);
  return device;
end $$;

create or replace function public.manage_kiosk(device uuid, operation text, device_name text default null,
  enabled boolean default null, new_secret text default null)
returns text language plpgsql security definer set search_path='' as $$
declare d public.kiosk_devices;
declare saved text;
begin
  select * into d from public.kiosk_devices where id=device for update;
  if not found or d.archived_at is not null or not private.manage_structure(d.branch_id) then
    raise exception 'Cihaz əlçatan deyil';
  end if;
  case operation
    when 'rename' then update public.kiosk_devices set name=trim(device_name) where id=device;
    when 'status' then update public.kiosk_devices set active=enabled where id=device;
    when 'archive' then
      update public.kiosk_devices set active=false, archived_at=now() where id=device;
      delete from private.kiosk_keys where device_id=device;
    when 'copy' then
      select copy_secret into saved from private.kiosk_keys where device_id=device;
      return saved;
    when 'rotate' then
      if new_secret is null or new_secret !~ '^[a-f0-9]{64}$' then raise exception 'Cihaz açarı yanlışdır'; end if;
      update private.kiosk_keys set copy_secret=new_secret,secret_digest=sha256(convert_to(new_secret,'UTF8'))
        where device_id=device;
      if not found then raise exception 'Cihaz açarı tapılmadı'; end if;
      return new_secret;
    else raise exception 'Əməliyyat yanlışdır';
  end case;
  return null;
end $$;

revoke execute on function public.set_branch_logo(uuid,text),public.get_branch_logo(uuid,uuid),
  public.manage_kiosk(uuid,text,text,boolean,text) from public,anon;
grant execute on function public.set_branch_logo(uuid,text),public.get_branch_logo(uuid,uuid),
  public.manage_kiosk(uuid,text,text,boolean,text) to authenticated;
alter table public.departments add column if not exists group_key text not null default 'general'
  check(group_key in ('general','sales','operations'));
grant insert(group_key) on public.departments to authenticated;

create or replace function public.save_branded_branch(operation text, company uuid, branch uuid, label text,
 enabled boolean, amount numeric, terms_text text, starts date, image_data text)
returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if operation is null or operation not in ('create_branch','edit_branch') then raise exception 'Əməliyyat yanlışdır'; end if;
  target:=public.platform_structure(operation,company,branch,label,enabled,amount,terms_text,starts);
  if image_data is not null then perform public.set_branch_logo(target,image_data); end if;
  return target;
end $$;
revoke execute on function public.save_branded_branch(text,uuid,uuid,text,boolean,numeric,text,date,text) from public,anon;
grant execute on function public.save_branded_branch(text,uuid,uuid,text,boolean,numeric,text,date,text) to authenticated;

create or replace function public.edit_grouped_department(department uuid,new_name text,new_group text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.change_department(department,new_name);
  update public.departments set group_key=new_group where id=department;
end $$;
revoke execute on function public.edit_grouped_department(uuid,text,text) from public,anon;
grant execute on function public.edit_grouped_department(uuid,text,text) to authenticated;
commit;
