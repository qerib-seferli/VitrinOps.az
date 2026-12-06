import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const sql = text => db.exec(text);
const one = async (text, params=[]) => (await db.query(text,params)).rows[0];
const admin='5f8c7fe1-117b-4882-b895-6e7b8b5c57e4';
const owner='aaa00000-0000-4000-8000-000000000001';
const worker='aaa00000-0000-4000-8000-000000000002';
const outsider='aaa00000-0000-4000-8000-000000000003';
const receiver='aaa00000-0000-4000-8000-000000000004';
const login = async uid => {
  await sql('reset role');
  await one("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
  await sql('set role authenticated');
};
await sql(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb,encrypted_password text);
create function auth.uid() returns uuid language sql as
  'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
grant usage on schema auth to authenticated,anon;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant insert,select on storage.objects to authenticated;
insert into auth.users(id,email) values ('${admin}','qerib.seferli@vitrinops.az'),('${owner}','owner@example.test'),
 ('${worker}','worker@example.test'),('${outsider}','elsewhere@example.test'),('${receiver}','receiver@example.test');
`);
const setup = await readFile(new URL('../supabase/setup.sql', import.meta.url),'utf8');
await sql(setup);
await sql(setup);
await login(admin);
assert.equal((await one('select public.is_platform_admin() as ok')).ok,true);
const c=(await one("insert into companies(name) values('Meyvəçi') returning id")).id;
const other=(await one("insert into companies(name) values('Digər şirkət') returning id")).id;
await sql('reset role');
await one("insert into members(user_id,company_id,full_name,access_role) values($1,$2,'Sahibkar','owner'),($3,$4,'Digər','owner')",
  [owner,c,outsider,other]);
await login(owner);
const b=(await one("insert into branches(company_id,name) values($1,'Pilot') returning id",[c])).id;
await sql('reset role');
const members=(await db.query("insert into members(user_id,company_id,branch_id,full_name,access_role) values($1,$3,$4,'Aynur','worker'),($2,$3,$4,'Vüqar','worker') returning id",
  [worker,receiver,c,b])).rows;
const [a,r]=members.map(m=>m.id);
await login(outsider);
assert.equal((await one('select count(*) from branches')).count,0);
await assert.rejects(one("insert into departments(branch_id,name) values($1,'Qadağan')",[b]),/row-level security/);
await login(owner);
const shift=(await one("insert into shifts(branch_id,member_id,planned_start,planned_end) values($1,$2,now()-interval '1 minute',now()+interval '2 hours') returning id",[b,a])).id;
const reason=(await one("insert into reasons(branch_id,category,label) values($1,'delay','Nəqliyyat') returning id",[b])).id;
const spec=[
  { key:'s1',title:'Qəbul',minutes:5,member:a,recipient:r,reviewer:r,photo:true,rating:true },
  { key:'s2',title:'Vitrin',minutes:5,member:a,after:['s1'] },
];
const template=(await one("insert into workflow_templates(branch_id,name,spec) values($1,'Pilot',$2) returning id",[b,JSON.stringify(spec)])).id;
await one('select launch_workflow($1,now())',[template]);
const [first,second]=(await db.query('select id from tasks order by step_key')).rows.map(row=>row.id);
await login(worker);
await one("select shift_action($1,'arrive',$2)",[shift,reason]);
await assert.rejects(one("select task_action($1,'start')",[second]),/hələ açılmayıb/);
await one("select task_action($1,'start')",[first]);
await one("select task_action($1,'complete')",[first]);
await one("select task_action($1,'complete')",[first]);
await assert.rejects(one("select task_action($1,'receive')",[first]),/siz deyilsiniz/);
await login(receiver);
await one("select task_action($1,'receive')",[first]);
const photo=(await one('select * from reserve_proof($1)',[first]));
await one("insert into storage.objects(bucket_id,name) values('task-proofs',$1)",[photo.object_path]);
await one("select task_action(task=>$1,operation=>'approve',stars=>4,proof=>$2)",[first,photo.id]);
await login(worker);
await one("select task_action($1,'start')",[second]);
await sql('reset role');
await one("update proofs set expires_at=now()-interval '1 minute' where id=$1",[photo.id]);
await login(receiver);
assert.equal((await one('select count(*) from storage.objects')).count,0);
assert.equal((await one('select rating from reviews')).rating,4);
await login(owner);
const ticket=(await one('select issue_feedback_ticket($1) as id',[b])).id;
await sql('reset role; set role anon');
await one("select submit_feedback($1,'yes')",[ticket]);
await assert.rejects(one("select submit_feedback($1,'no')",[ticket]),/vaxtı keçib/);
await sql('reset role');
const upgrade=await readFile(new URL('../supabase/management-upgrade.sql',import.meta.url),'utf8');
await sql(upgrade);
await sql(upgrade);
const localAdmin='aaa00000-0000-4000-8000-000000000005';
const manager='aaa00000-0000-4000-8000-000000000006';
await one("insert into auth.users(id,email) values($1,'branch@example.test'),($2,'manager@example.test')",[localAdmin,manager]);
const [localRecord,managerRecord]=(await db.query(
  "insert into members(user_id,company_id,branch_id,full_name,access_role) values($1,$3,$4,'Filial admini','branch_admin'),($2,$3,$4,'Müdir','manager') returning id",
  [localAdmin,manager,c,b])).rows;

await login(owner);
await assert.rejects(one("insert into branches(company_id,name) values($1,'  pILOT  ')",[c]),/eyni adda filial/);
const dept=(await one("insert into departments(branch_id,name) values($1,'Meyvə') returning id",[b])).id;
assert.equal((await one('select managed_auth_account($1) as id',[localRecord.id])).id,localAdmin);
await login(manager);
assert.equal((await one('select id from departments where id=$1',[dept])).id,dept);
await assert.rejects(one("insert into departments(branch_id,name) values($1,'Qadağan')",[b]),/row-level security/);
await assert.rejects(one("select change_department($1,'Qadağan')",[dept]),/icazəniz yoxdur/);
await login(localAdmin);
assert.equal((await one('select managed_auth_account($1) as id',[localRecord.id])).id,null);
assert.equal((await one('select managed_auth_account($1) as id',[managerRecord.id])).id,manager);
await one("select edit_member($1,'Yeni müdir','Rəhbər',$2,'manager')",[managerRecord.id,dept]);
await assert.rejects(one('select change_department($1)',[dept]),/başqa şöbəyə/);
await one("select edit_member($1,'Yeni müdir','Rəhbər',null,'manager')",[managerRecord.id]);
await one('select change_department($1)',[dept]);
await one('select set_member_active($1,false)',[managerRecord.id]);
assert.equal((await one('select active from members where id=$1',[managerRecord.id])).active,false);
await one('select set_member_active($1,true)',[managerRecord.id]);
await sql('reset role');
await one("update auth.users set raw_app_meta_data=jsonb_build_object('vo_password_reset','test'),encrypted_password='temp' where id=$1",[manager]);
await login(manager);
assert.equal((await one('select password_change_required() as ok')).ok,true);
assert.equal((await one('select count(*) from branches')).count,0);
await sql('reset role');
await one("update auth.users set encrypted_password='changed' where id=$1",[manager]);
await login(manager);
assert.equal((await one('select password_change_required() as ok')).ok,false);
assert.equal((await one('select count(*) from branches')).count,1);
await login(localAdmin);
await one('select archive_member($1)',[managerRecord.id]);
await assert.rejects(one('select set_member_active($1,true)',[managerRecord.id]),/icazəniz yoxdur/);
console.log('Passed: management migration twice, duplicate branch, read-only manager, scoped password reset, password gate, archival');
console.log('Passed: idempotent setup, tenant isolation, shift, dependency, dual handoff, review, expired proof access, rating retention, feedback replay');
await db.close();
