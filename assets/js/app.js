import { presets } from './work-presets.js';
import { client, kiosk, rpc, read, add, result, provision, uploadProof } from './api.js?v=4';

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const args = new URLSearchParams(location.search);
const state = { schedule: [], publishId: null, preset: '', setupSection: '', session: null, page: 'today', branch: '', draft: [], deadline: 0, generation: 0 };
const title = {
  waiting: 'Gözləyir', doing: 'İcradadır', blocked: 'Maneə var', handoff: 'Təhvil gözlənilir',
  review: 'Yoxlanılır', done: 'Tamamlanıb', owner: 'Şirkət admini', branch_admin: 'Filial admini',
  manager: 'Müdir', shift_lead: 'Növbə administratoru', worker: 'İşçi',
};
const categories = {
  delay:'Gecikmə', early:'Erkən çıxış', obstacle:'Maneə', extension:'Əlavə vaxt',
  substitution:'Əvəzləmə', rework:'Düzəliş', break:'Fasilə', feedback:'Müştəri rəyi', appeal:'Etiraz',
};
const date = (value, zone = 'Asia/Baku') => value ? new Intl.DateTimeFormat('az-AZ', {
  dateStyle: 'short', timeStyle: 'short', timeZone: zone,
}).format(new Date(value)) : '—';
const azInput = id => id ? new Date(id + ':00+04:00').toISOString() : null;
const options = (rows, label = x => x.name) => rows.map(x => [x.id, label(x)]);
const translated = obj => Object.entries(obj);
const labelMember = x => x.full_name + (x.job_title ? ' · ' + x.job_title : '');
const byId = (rows, id) => rows.find(row => row.id === id);

function element(tag, value, className) {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  if (className) el.className = className;
  return el;
}
function button(value, action, style = '') {
  const el = element('button', value, style);
  el.type = 'button';
  el.onclick = () => run(el, action);
  return el;
}
async function run(control, action) {
  control.disabled = true;
  notice.textContent = '';
  try { await action(); }
  catch (error) { notice.textContent = error.message; }
  finally { control.disabled = false; }
}
function field(name, caption, kind = 'text', values = [], required = true) {
  const label = element('label', caption);
  const control = element(kind === 'select' ? 'select' : 'input');
  control.name = name;
  control.required = required;
  if (kind === 'select') {
    if (!required || !values.length) control.add(new Option('Seçin', ''));
    values.forEach(([key, text]) => control.add(new Option(text, key)));
  } else {
    control.type = kind;
    if (kind === 'file') control.accept = 'image/*';
    if (kind === 'text') control.maxLength = 160;
    if (kind === 'password') control.autocomplete = 'off';
  }
  label.append(control);
  return label;
}
function panel(heading, ...children) {
  const box = element('section', null, 'panel');
  if (heading) box.append(element('h2', heading));
  box.append(...children);
  return box;
}
function form(heading, controls, handler, submitLabel = 'Saxla') {
  const f = element('form');
  const submit = element('button', submitLabel);
  submit.type = 'submit';
  f.append(...controls, submit);
  f.onsubmit = event => {
    event.preventDefault();
    if (submit.disabled) return;
    const inputs = Object.fromEntries(new FormData(f));
    run(submit, () => handler(inputs));
  };
  return heading ? panel(heading, f) : f;
}
function show(...items) {
  app.replaceChildren(...items);
  app.setAttribute('aria-busy', 'false');
}
function go(page) { state.page = page; return render(); }
async function refresh(message = 'Saxlanıldı') { await render(); notice.textContent = message; }

function login() {
  nav.replaceChildren();
  const heading = kiosk ? 'Ortaq cihazda giriş' : 'Hesabınıza daxil olun';
  const entry = form(heading, [
    field('email','E-poçt','email'), field('password','Şifrə','password'),
  ], async values => {
    const { session } = await result(client.auth.signInWithPassword(values));
    state.session = session;
    state.deadline = Date.now() + 120000;
    await go('today');
  }, 'Daxil ol');
  const other = element('a', kiosk ? 'Şəxsi giriş' : 'Ortaq cihaz rejimi');
  other.href = kiosk ? './' : './?kiosk=1';
  const screen=element('div',null,'login-screen');
  screen.append(element('h1',kiosk?'Ortaq cihaz':'VitrinOps'),entry,other);
  show(screen);
}
async function logout() {
  state.generation++;
  stopLive();
  state.session = null;
  state.branch = '';
  state.staffMember = '';
  state.setupSection = '';
  state.draft = [];
  state.draftName = '';
  state.draftTemplate = '';
  state.schedule = [];
  state.publishId = null;
  state.preset = '';
  state.deadline = 0;
  login();
  await result(client.auth.signOut({ scope:'local' }));
}
if (kiosk) {
  for (const event of ['pointerdown','keydown']) document.addEventListener(event, () => {
    if (state.session && Date.now() < state.deadline) state.deadline = Date.now() + 120000;
  });
  addEventListener('pagehide', () => { state.session = null; state.generation++; });
  addEventListener('pageshow', event => { if (event.persisted) logout().catch(console.error); });
}
let liveChannel;
let liveKey = '';
let lastLiveRefresh;
let pendingLiveUpdate = false;
function stopLive() {
  clearTimeout(lastLiveRefresh);
  pendingLiveUpdate = false;
  if (liveChannel) client.removeChannel(liveChannel).catch(console.error);
  liveChannel = undefined;
  liveKey = '';
}
function listenToBranch(branch) {
  const nextKey = state.session.user.id + ':' + branch;
  if (liveKey === nextKey) return;
  stopLive();
  liveKey = nextKey;
  const changed = () => {
    pendingLiveUpdate = true;
    clearTimeout(lastLiveRefresh);
    lastLiveRefresh = setTimeout(updateLive, 750);
  };
  liveChannel = client.channel('branch:' + branch)
    .on('postgres_changes', {event:'*',schema:'public',table:'tasks',filter:'branch_id=eq.'+branch},changed)
    .on('postgres_changes', {event:'*',schema:'public',table:'shifts',filter:'branch_id=eq.'+branch},changed)
    .subscribe();
}
function updateLive() {
  if (!pendingLiveUpdate || state.page!=='today' || !state.session || document.hidden) return;
  if (app.getAttribute('aria-busy')==='true' || app.contains(document.activeElement)) {
    notice.textContent='Yeni məlumat var. Bu gün ekranını yeniləyə bilərsiniz.';
    return;
  }
  pendingLiveUpdate=false;
  render().catch(error=>{notice.textContent=error.message;});
}
addEventListener('focus',updateLive);
// A predecessor may belong to another worker and its change event is not visible to this account.
setInterval(()=>{
  if (!state.session || state.page!=='today' || !state.branch || document.hidden ||
      app.getAttribute('aria-busy')==='true' || app.contains(document.activeElement)) return;
  render().catch(error=>{notice.textContent=error.message;});
},30000);

const warned = new Set();
let sound = false;
let audio;
function tick() {
  if (kiosk && state.session && Date.now() >= Math.min(state.deadline, state.session.expires_at * 1000)) {
    logout().catch(console.error);
    return;
  }
  document.querySelectorAll('[data-clock]').forEach(el => {
    const elapsed = Math.floor((Date.now() - Number(el.dataset.clock))/1000);
    const seconds = Math.abs(elapsed);
    const time = [Math.floor(seconds/60), seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    el.textContent = elapsed < 0 ? time : 'Gecikir · ' + time;
    if (elapsed >= 0 && el.dataset.alert && !warned.has(el.dataset.alert) && sound) {
      warned.add(el.dataset.alert);
      const voice=window.speechSynthesis?.getVoices().find(v=>v.lang.toLowerCase().startsWith('az'));
      if (voice && el.dataset.speech) {
        const utterance=new SpeechSynthesisUtterance(el.dataset.speech);
        utterance.voice=voice;
        utterance.lang=voice.lang;
        window.speechSynthesis.speak(utterance);
        return;
      }
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.value = 0.08;
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.24);
    }
  });
}
setInterval(tick, 1000);
function clock(value, id = '', speech = '') {
  const el = element('strong', '', 'clock');
  el.dataset.clock = new Date(value).getTime();
  el.dataset.alert = id;
  el.dataset.speech = speech;
  return el;
}

function workerActions(shift, reasons) {
  const selectors = category => options(reasons.filter(r=>r.category===category && r.active), r=>r.label);
  const act = (op, reason) => rpc('shift_action', { shift:shift.id, operation:op, reason:reason||null }).then(()=>refresh());
  const head = panel('Növbəm', element('p', date(shift.planned_start)+' — '+date(shift.planned_end)),
    element('p', 'Giriş '+date(shift.arrived_at)+' · Çıxış '+date(shift.departed_at)));
  if (shift.on_leave || shift.departed_at) return head;
  if (!shift.arrived_at) {
    head.append(form('', [field('reason','Gecikmə səbəbi','select',selectors('delay'),false)],
      v=>act('arrive',v.reason),'İşə başladım'));
  } else {
    head.append(form('', [field('reason','Fasilə səbəbi','select',selectors('break'),false)],
      v=>act('break_start',v.reason),'Fasiləyə çıxıram'), button('İşə qayıtdım',()=>act('break_end')),
      form('', [field('reason','Erkən çıxış səbəbi','select',selectors('early'),false)],
        v=>act('depart',v.reason),'Növbəni bitir'));
  }
  return head;
}
function table(columns, rows) {
  const container = element('div', null, 'table-wrap');
  const t = element('table');
  const thead = t.createTHead().insertRow();
  columns.forEach(col => thead.append(element('th',col)));
  const body = t.createTBody();
  rows.forEach(row => {
    const tr = body.insertRow();
    row.forEach(value => {
      const td = tr.insertCell();
      td.append(value instanceof Node ? value : String(value ?? '—'));
    });
  });
  container.append(t);
  return container;
}
function taskCard(task, data) {
  const { reasons, members, own, manager, requests } = data;
  const ownTask = own.includes(task.member_id);
  const call = (operation, more = {}) => rpc('task_action', { task:task.id, operation, ...more }).then(()=>refresh());
  const confirmWork = (operation,outcome) => rpc('store_task_confirm',{task:task.id,operation,outcome}).then(()=>refresh());
  const selector = category => options(reasons.filter(x=>x.category===category && x.active), x=>x.label);
  const p = panel(task.title, element('p', task.criterion), element('p', title[task.state] + ' · ' +
    (byId(members,task.member_id)?.full_name || 'İcraçı')));
  if (task.state === 'doing' && task.due_at) p.append(clock(task.due_at, ownTask ? task.id : '',
    (byId(members,task.member_id)?.full_name||'') + ', ' + task.title + ' tapşırığının vaxtı keçib.'));
  if (task.reason_id) p.append(element('p', byId(reasons,task.reason_id)?.label));
  if (task.state==='waiting') {
    const waitingOn=data.availability.get(task.id)||0;
    if (waitingOn) p.append(element('p','Əvvəlki addımların təsdiqi gözlənilir · '+waitingOn));
    else if (new Date(task.available_at)>new Date()) p.append(element('p','Açılır · '+date(task.available_at)));
    else if (ownTask) p.append(button('İşə başla',()=>call('start')));
  }
  if (ownTask && task.state==='doing') {
    p.append(task.recipient_id ?
      form('',[field('outcome','Təhvilin nəticəsi','select',[['completed','Tam təhvil'],['partial','Qismən təhvil']])],
        v=>confirmWork('complete',v.outcome),'Təhvil ver') :
      button('✓ İcra olundu',()=>confirmWork('complete','completed')),
      form('', [field('reason','Maneə','select',selector('obstacle'))],
        v=>call('block',{reason:v.reason}),'Maneə var'),
      form('', [field('reason','Uzatma səbəbi','select',selector('extension'))],
        v=>call('extend',{reason:v.reason,minutes:5}),'+5 dəqiqə istə'));
  }
  if (task.state==='handoff' && own.includes(task.recipient_id)) p.append(form('',[field('outcome','Qəbulun nəticəsi','select',[
    ['accepted','Uyğundur'],['accepted_with_issue','Uyğunsuzluq var'],
  ])],v=>confirmWork('receive',v.outcome),'Təhvili qəbul et'));
  if (manager && task.state==='blocked') p.append(button('İcranı davam etdir',()=>call('resume')));
  if (manager && ['waiting','doing','blocked'].includes(task.state)) {
    p.append(form('', [
      field('target','Əvəz edən əməkdaş','select',options(members.filter(m=>m.branch_id===task.branch_id && m.active &&
        ![task.member_id,task.reviewer_id,task.recipient_id].includes(m.id)),labelMember)),
      field('reason','Əvəzləmə səbəbi','select',selector('substitution')),
    ],v=>call('substitute',v),'Əvəzlə'));
  }
  if (manager && task.state==='doing') for (const req of requests.filter(x=>x.task_id===task.id && x.decision===null)) {
    p.append(element('p',req.minutes+' dəqiqə · '+(byId(reasons,req.reason_id)?.label||'')),
      button('Vaxt ver',()=>call('approve_time',{target:req.id})),
      button('Vaxt vermə',()=>call('reject_time',{target:req.id}),'secondary'));
  }
  if (task.state==='review' && (own.includes(task.reviewer_id) || (manager && !ownTask))) {
    p.append(form('', [
      field('operation','Yoxlama nəticəsi','select',[['approve','Təsdiqlə'],['rework','Düzəlişə qaytar']]),
      field('stars','Ulduz','select',[1,2,3,4,5].map(n=>[n,'★'.repeat(n)]),task.rating_required),
      field('reason','Düzəliş səbəbi','select',selector('rework'),false),
      field('photo','Yoxlama fotosu','file',[],task.photo_required),
    ], async values => {
      if (values.operation==='rework' && !values.reason) throw new Error('Düzəliş səbəbini seçin.');
      const proof = await uploadProof(task.id,values.photo);
      await call(values.operation,{reason:values.reason||null,stars:Number(values.stars)||null,proof});
    },'Yoxlamanı saxla'));
  }
  return p;
}

async function today(data) {
  const { branch, members, own, manager, reasons } = data;
  const calendar = new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
  const parts=Object.fromEntries(calendar.formatToParts(new Date()).map(part=>[part.type,part.value]));
  const day=parts.year+'-'+parts.month+'-'+parts.day;
  const dayStart = new Date(day+'T00:00:00+04:00').getTime();
  const from=new Date(dayStart).toISOString(), until=new Date(dayStart+86400000).toISOString();
  const [shifts,tasks,requests,breaks] = await Promise.all([
    read('shifts',q=>q.eq('branch_id',branch).lt('planned_start',until)
      .or('planned_end.gt.'+from+',and(arrived_at.not.is.null,departed_at.is.null)').order('planned_start')),
    read('tasks',q=>q.eq('branch_id',branch).neq('state','done').order('available_at').order('step_key').limit(250)),
    read('extension_requests',q=>q.is('decision',null).limit(100)),
    read('breaks',q=>q.is('ended_at',null)),
  ]);
  const waiting=tasks.filter(task=>task.state==='waiting').map(task=>task.id);
  const counts=waiting.length?await rpc('store_task_availability',{task_ids:waiting}):[];
  const availability=new Map(counts.map(row=>[row.task_id,row.waiting_on]));
  const onBreak=new Set(breaks.map(b=>b.shift_id));
  const todayShifts = shifts.filter(s=>new Date(s.planned_start).getTime()<dayStart+86400000 && new Date(s.planned_end).getTime()>dayStart);
  const mine = shifts.filter(s=>own.includes(s.member_id) && (
    (s.arrived_at && !s.departed_at) || todayShifts.includes(s)));
  const soundButton = button(sound?'Səsi bağla':'Səsi aç', async () => {
    sound=!sound;
    if (sound) {
      audio ||= new AudioContext();
      await audio.resume();
    }
    soundButton.textContent=sound?'Səsi bağla':'Səsi aç';
  },'secondary');
  const list = [soundButton,...mine.map(s=>workerActions(s,reasons))];
  if (manager) {
    list.push(panel('Bugünkü heyət',table(['№','Əməkdaş','Plan','Giriş','Vəziyyət'],todayShifts
      .sort((a,b)=>(a.arrival_order||Infinity)-(b.arrival_order||Infinity))
      .map(s=>[s.arrival_order,byId(members,s.member_id)?.full_name,date(s.planned_start),date(s.arrived_at),
        s.on_leave?'İcazədə':s.departed_at?'Növbəni bitirib':s.arrived_at?(onBreak.has(s.id)?'Fasilədə':'İşdə'):
          (Date.now()>new Date(s.planned_end).getTime()?'Gəlməyib':
            (Date.now()>new Date(s.planned_start).getTime()?clock(s.planned_start):'Gözlənilir'))]))));
  }
  if (!tasks.length) list.push(panel('Açıq iş yoxdur'));
  const groups=[
    ['İcra və maneələr',['doing','blocked']],
    ['Təhvil və yoxlama',['handoff','review']],
    ['Gözləyən işlər',['waiting']],
  ];
  for (const [name,states] of groups) {
    const matches=tasks.filter(t=>states.includes(t.state));
    if (!matches.length) continue;
    const cards=element('div',null,'cards');
    matches.forEach(t=>cards.append(taskCard(t,{...data,requests,availability})));
    list.push(panel(name,cards));
  }
  return list;
}

function setup(data) {
  const { platform, companies, branch, members, branches, departments, templates, manager } = data;
  const sections = new Map();
  const section = (label,...items) => {
    if (!sections.has(label)) sections.set(label,[]);
    sections.get(label).push(...items);
  };
  const view = () => {
    if (!sections.size) return [];
    const selected = sections.has(state.setupSection) ? state.setupSection : sections.keys().next().value;
    const layout=element('div',null,'setup-layout');
    const menu=element('div',null,'setup-menu');
    menu.setAttribute('role','navigation');
    menu.setAttribute('aria-label','Quruluş bölmələri');
    const content=element('div',null,'setup-content');
    content.id='setup-content';
    const select = label => {
      state.setupSection=label;
      for (const item of menu.children) {
        if (item.textContent===label) item.setAttribute('aria-current','true');
        else item.removeAttribute('aria-current');
      }
      content.replaceChildren(element('h2',label,'section-title'),...sections.get(label));
    };
    for (const label of sections.keys()) {
      const tab=button(label,async()=>select(label),'secondary');
      tab.setAttribute('aria-controls',content.id);
      menu.append(tab);
    }
    select(selected);
    layout.append(menu,content);
    return [layout];
  };
  const company = byId(branches,branch)?.company_id;
  const ownerCompanies = companies.filter(c=>members.some(m=>data.own.includes(m.id) && m.company_id===c.id && m.access_role==='owner'));
  if (platform) {
    section('Şirkətlər',form('Yeni şirkət',[field('name','Şirkətin adı')],async v=>{
      await add('companies',v); await refresh();
    }));
    section('Şirkətlər',form('İlk şirkət admini',[
      field('company_id','Şirkət','select',options(companies)), field('full_name','Ad və soyad'),
      field('email','E-poçt','email'), field('password','İlkin şifrə · ən az 12 simvol','password'),
    ],async v=>{ await provision({...v,access_role:'owner'}); await refresh('Şirkət admini yaradıldı'); }));
    section('Şirkətlər',form('Şirkətin vəziyyəti',[
      field('id','Şirkət','select',options(companies)),
      field('active','Vəziyyət','select',[['true','Aktiv'],['false','Deaktiv']]),
    ], async v=>{ await result(client.from('companies').update({active:v.active==='true'}).eq('id',v.id)); await refresh(); }));
  }
  if (ownerCompanies.length) section('Filiallar',form('Yeni filial',[
    field('company_id','Şirkət','select',options(ownerCompanies)),field('name','Filialın adı'),
  ],async v=>{ await add('branches',v); await refresh(); }));
  if (!branch || !manager) return view();
  const owner = ownerCompanies.some(c=>c.id===company);
  const branchAdmin = members.some(m=>data.own.includes(m.id) && m.branch_id===branch && m.access_role==='branch_admin');
  const canManage = owner || branchAdmin;
  const activeDepartments = departments.filter(d=>!d.archived_at);
  const departmentPanel = panel('Şöbələr');
  const prefill = (control, value) => {
    control.querySelector('input,select').value = value ?? '';
    return control;
  };
  if (activeDepartments.length && !canManage) {
    departmentPanel.append(table(['Şöbə'],activeDepartments.map(d=>[d.name])));
  } else if (!activeDepartments.length) departmentPanel.append(element('p','Bu filialda şöbə yaradılmayıb.'));
  if (canManage) {
    departmentPanel.append(form('Yeni şöbə',[field('name','Şöbə adı')],async v=>{
      await add('departments',{...v,branch_id:branch}); await refresh();
    }));
    for (const d of activeDepartments) {
      const edit=element('details',null,'setup-disclosure');
      edit.append(element('summary',d.name),
        form('',[prefill(field('name','Şöbənin adı'),d.name)],async v=>{
          await rpc('change_department',{department:d.id,new_name:v.name}); await refresh();
        },'Adı saxla'),button('Şöbəni sil',async()=>{
          if (!confirm(d.name+' şöbəsini siyahıdan silmək istəyirsiniz?')) return;
          await rpc('change_department',{department:d.id}); await refresh('Şöbə silindi');
        },'secondary'));
      departmentPanel.append(edit);
    }
  }
  section('Şöbələr',departmentPanel);
  if (owner) section('Filiallar',form('Filialın adını dəyiş',[
    field('id','Filial','select',options(branches.filter(b=>ownerCompanies.some(c=>c.id===b.company_id)))),
    field('name','Yeni ad'),
  ],async v=>{await result(client.from('branches').update({name:v.name}).eq('id',v.id)); await refresh();}));
  const branchMembers = members.filter(m=>m.branch_id===branch && !m.archived_at);
  const roles = translated(title).filter(([key])=>[
    ...(owner?['branch_admin']:[]),'manager','shift_lead','worker',
  ].includes(key));
  const departmentOptions = options(activeDepartments);
  const staff = panel('Əməkdaşlar');
  for (const active of [true,false]) {
    const rows=branchMembers.filter(m=>m.active===active);
    staff.append(element('h3',(active?'Aktiv':'Deaktiv')+' · '+rows.length));
    if (rows.length) staff.append(table(['Ad və soyad','Səlahiyyət','Şöbə'],rows.map(m=>[
      labelMember(m),title[m.access_role],byId(departments,m.department_id)?.name,
    ])));
  }
  if (!branchMembers.length) staff.append(element('p','Bu filialda əməkdaş yoxdur.'));
  if (canManage) {
    const newAccount=element('details',null,'setup-disclosure');
    newAccount.append(element('summary','Yeni əməkdaş hesabı'),form('',[
      field('full_name','Ad və soyad'),field('email','E-poçt','email'),
      field('password','İlkin şifrə · ən az 12 simvol','password'),
      field('job_title','Vəzifə'),field('department_id','Şöbə','select',departmentOptions,false),
      prefill(field('access_role','Səlahiyyət','select',roles),'worker'),
    ],async v=>{ await provision({...v,branch_id:branch,company_id:company}); await refresh('Aktiv əməkdaş yaradıldı'); }));
    staff.prepend(newAccount);
    const manageable = branchMembers.filter(m=>!data.own.includes(m.id) && roles.some(([role])=>role===m.access_role));
    const selected = byId(manageable,state.staffMember);
    if (manageable.length) {
      staff.append(form('',[prefill(field('id','İdarə ediləcək əməkdaş','select',options(manageable,labelMember)),selected?.id)],
        async v=>{ state.staffMember=v.id; await render(); },'Aç'));
    }
    if (selected) {
      const member = selected.id;
      staff.append(form('Əməkdaşı redaktə et',[
        prefill(field('display_name','Ad və soyad'),selected.full_name),
        prefill(field('position_name','Vəzifə','text',[],false),selected.job_title),
        prefill(field('department','Şöbə','select',departmentOptions,false),selected.department_id),
        prefill(field('new_role','Səlahiyyət','select',roles),selected.access_role),
      ],async v=>{ await rpc('edit_member',{...v,member,department:v.department||null}); await refresh(); }));
      staff.append(form('Giriş e-poçtunu dəyiş',[field('email','Yeni e-poçt','email')],
        async v=>{ await provision({...v,operation:'change_email',member}); await refresh('E-poçt dəyişdirildi'); }));
      staff.append(form('Müvəqqəti şifrə təyin et',[field('password','Müvəqqəti şifrə · ən az 12 simvol','password')],
        async v=>{await provision({...v,operation:'reset_password',member}); await refresh('Müvəqqəti şifrə təyin edildi');}));
      staff.append(button(selected.active?'Deaktiv et':'Aktiv et',async()=>{
        await rpc('set_member_active',{member,enabled:!selected.active}); await refresh();
      },'secondary'),button('Əməkdaşı siyahıdan sil',async()=>{
        if (!confirm(selected.full_name+' siyahıdan silinsin? Əməliyyat tarixçəsi saxlanacaq.')) return;
        await rpc('archive_member',{member}); state.staffMember=''; await refresh('Əməkdaş silindi');
      },'secondary'));
    }
  }
  if (canManage && data.reasons.length) {
    const reasonList=panel('Mövcud səbəblər');
    for (const reason of data.reasons) {
      reasonList.append(form('',[prefill(field('label',categories[reason.category]),reason.label)],
        async v=>{ await result(client.from('reasons').update({label:v.label}).eq('id',reason.id)); await refresh(); },
        'Dəyişikliyi saxla'),button(reason.label+' · '+(reason.active?'Deaktiv et':'Aktiv et'),async()=>{
        await result(client.from('reasons').update({active:!reason.active}).eq('id',reason.id)); await refresh();
      },'secondary'));
    }
    section('Hazır səbəblər',reasonList);
  }
  section('Əməkdaşlar',staff);
  section('Hazır səbəblər',
    form('Yeni səbəb',[field('category','Kateqoriya','select',translated(categories)),field('label','Seçim mətni')],
      async v=>{ await add('reasons',{...v,branch_id:branch}); await refresh(); }));
  const employees = options(members.filter(m=>m.branch_id===branch&&m.active&&!m.archived_at),labelMember);
  const schedule=panel('Növbə planı (Bakı vaxtı)',form('',[
    field('member','Əməkdaş','select',employees),field('start','Başlanğıc','datetime-local'),
    field('end','Son','datetime-local'),field('break_start','Fasilənin başlanğıcı','datetime-local',[],false),
    field('break_end','Fasilənin sonu','datetime-local',[],false),
    field('leave','İcazə','select',[['false','İş növbəsi'],['true','Təsdiqli icazə']]),
  ],async v=>{
    const entry={member:v.member,start:azInput(v.start),end:azInput(v.end),
      break_start:azInput(v.break_start),break_end:azInput(v.break_end),leave:v.leave==='true'};
    if (!(entry.end>entry.start) || Boolean(entry.break_start)!==Boolean(entry.break_end) ||
        (entry.break_start && !(entry.break_start>=entry.start && entry.break_end<=entry.end && entry.break_end>entry.break_start))) {
      throw new Error('Növbə və fasilə vaxtlarını yoxlayın.');
    }
    if (state.schedule.some(s=>s.member===entry.member && s.start<entry.end && s.end>entry.start)) {
      throw new Error('Əməkdaşın növbələri üst-üstə düşür.');
    }
    state.schedule.push(entry); state.publishId=null; await render();
  },'Plana əlavə et'));
  if (state.schedule.length) {
    schedule.append(table(['Əməkdaş','Başlanğıc','Son',''],state.schedule.map((entry,index)=>[
      byId(members,entry.member)?.full_name,date(entry.start),date(entry.end),
      button('Çıxar',async()=>{state.schedule.splice(index,1);state.publishId=null;await render();},'secondary'),
    ])));
    schedule.append(form('',[
      field('template','İş şablonu','select',options(templates),false),
      field('start','İş zəncirinin başlama vaxtı','datetime-local',[],false),
    ],async v=>{
      if (Boolean(v.template)!==Boolean(v.start)) throw new Error('Şablonu və başlama vaxtını birlikdə seçin.');
      const payload={branch,entries:state.schedule,template:v.template||null,start_at:azInput(v.start)};
      const fingerprint=JSON.stringify(payload);
      if (state.publishFingerprint!==fingerprint || !state.publishId) state.publishId=crypto.randomUUID();
      state.publishFingerprint=fingerprint;
      await rpc('publish_store_plan',{...payload,plan:state.publishId});
      state.schedule=[]; state.publishId=null; await refresh('Növbə planı dərc edildi');
    },'Planı dərc et'));
  }
  section('Növbələr',schedule);
  const starter=panel('Hazır iş ardıcıllığı',form('',[
    field('preset','Nümunə','select',presets.map((item,index)=>[index,item.name])),
  ],async v=>{state.preset=v.preset;await render();},'Seç'));
  if (state.preset!=='') {
    const preset=presets[Number(state.preset)];
    const roles=[...new Set(preset.steps.flatMap(step=>[step[3],step[5],step[6]].filter(Boolean)))];
    const fields=roles.map((role,i)=>prefill(field('role'+i,role,'select',[['','Seçin'],...employees]),
      members.find(m=>m.branch_id===branch&&m.active&&m.job_title?.toLocaleLowerCase('az')===role.toLocaleLowerCase('az'))?.id));
    starter.append(element('p',preset.steps.map(step=>step[0]).join(' → ')),
      form('',fields,async v=>{
        if (state.draft.length && !confirm('Cari qaralama hazır ardıcıllıqla əvəz edilsin?')) return;
        const assigned=role=>v['role'+roles.indexOf(role)]||'';
        const next=preset.steps.map(([title,criterion,minutes,role,after=[],recipient,reviewer],index)=>({
          key:'s'+(index+1),title,criterion,minutes,member:assigned(role),recipient:assigned(recipient),
          reviewer:assigned(reviewer),after:after.map(i=>'s'+(i+1)),photo:Boolean(reviewer),rating:Boolean(reviewer),
        }));
        if (next.some(step=>!step.member||step.member===step.recipient||step.member===step.reviewer)) {
          throw new Error('İcraçıları seçin. Təhvil alan və yoxlayan öz işlərini təsdiqləyə bilməz.');
        }
        state.draft=next;state.draftName=preset.name;state.draftTemplate='';state.preset='';await render();
      },'Qaralamaya əlavə et'));
  }
  section('İş şablonları',starter);
  const draft = panel('İş zənciri qurucusu');
  if (state.draft.length) {
    draft.append(table(['Addım','İcraçı','Dəqiqə','Asılılıq'],state.draft.map(step=>[step.title,
        byId(members,step.member)?.full_name,step.minutes,step.after.map(key=>state.draft.find(item=>item.key===key)?.title||key).join(', ')])),
      button('Son addımı çıxar',async()=>{state.draft.pop(); await render();},'secondary'));
  }
  draft.append(form('',[
    field('title','Addımın adı'),field('criterion','Keyfiyyət meyarı'),field('minutes','Dəqiqə','number'),
    field('member','İcraçı','select',employees),field('recipient','Təhvil alan','select',employees,false),
    field('reviewer','Yoxlayan','select',employees,false),
    field('proof','Yoxlama tələbi','select',[['none','Standart'],['both','Foto və ulduz']]),
    ...state.draft.map(step=>field('after_'+step.key,'«'+step.title+'» tamamlanmalıdır','select',[
      ['no','Xeyr'],['yes','Bəli'],
    ])),
  ],async v=>{
    if (state.draft.length>=100 || Number(v.minutes)<1 || Number(v.minutes)>1440) throw new Error('Müddəti və addım sayını yoxlayın.');
    if ((v.reviewer===v.member)||(v.recipient===v.member)||(v.proof==='both'&&!v.reviewer)) throw new Error('Məsulları yoxlayın.');
    state.draft.push({key:'s'+(state.draft.length+1),title:v.title,criterion:v.criterion,minutes:Number(v.minutes),
      member:v.member,recipient:v.recipient,reviewer:v.reviewer,photo:v.proof==='both',rating:v.proof==='both',
      after:state.draft.filter(s=>v['after_'+s.key]==='yes').map(s=>s.key)});
    await render();
  },'Addım əlavə et'));
  if (state.draft.length) draft.append(form('',[
    prefill(field('name','Şablonun adı'),state.draftName),
    prefill(field('existing','Yenilənəcək şablon','select',options(templates),false),state.draftTemplate),
  ],async v=>{
    const payload={name:v.name,spec:state.draft};
    if (v.existing) await result(client.from('workflow_templates').update(payload).eq('id',v.existing));
    else await add('workflow_templates',{...payload,branch_id:branch});
    state.draft=[]; state.draftName=''; state.draftTemplate=''; await refresh('Şablon saxlandı');
  },'Şablonu saxla'));
  section('İş şablonları',draft,form('İş zəncirini başlat (Bakı vaxtı)',[
    field('template','Şablon','select',options(templates)),field('start','Başlama vaxtı','datetime-local'),
  ],async v=>{ const payload={branch,entries:[],template:v.template,start_at:azInput(v.start)};
    const fingerprint=JSON.stringify(payload);
    if (state.publishFingerprint!==fingerprint || !state.publishId) state.publishId=crypto.randomUUID();
    state.publishFingerprint=fingerprint;
    await rpc('publish_store_plan',{...payload,plan:state.publishId});
    state.publishId=null; await refresh('İş zənciri yaradıldı'); }));
  if (templates.length) section('İş şablonları',form('Şablonu redaktəyə aç',[field('id','Şablon','select',options(templates))],
    async v=>{ const template=byId(templates,v.id); state.draft=structuredClone(template.spec);
      state.draftName=template.name; state.draftTemplate=template.id; await render(); },'Addımları yüklə'));
  return view();
}

async function reports(data) {
  const { branch, members } = data;
  const range = state.range || {};
  const departmentMembers = members.filter(m=>m.branch_id===branch&&(!range.department||m.department_id===range.department));
  const memberIds=range.member?[range.member]:departmentMembers.map(m=>m.id);
  const scoped=Boolean(range.department||range.member);
  const filtered = (column,q) => {
    q=q.eq('branch_id',branch);
    if (range.from) q=q.gte(column,azInput(range.from+'T00:00'));
    if (range.to) {
      const next=new Date(new Date(azInput(range.to+'T00:00')).getTime()+86400000).toISOString();
      q=q.lt(column,next);
    }
    return q.order(column,{ascending:false}).limit(1000);
  };
  const [allShifts,allTasks,feedback] = await Promise.all([
    read('shifts',q=>filtered('planned_start',q)),read('tasks',q=>filtered('available_at',q)),
    read('feedback',q=>filtered('created_at',q)),
  ]);
  const shifts=scoped?allShifts.filter(s=>memberIds.includes(s.member_id)):allShifts;
  const tasks=scoped?allTasks.filter(t=>memberIds.includes(t.member_id)):allTasks;
  const late=shifts.filter(s=>s.arrived_at&&s.arrived_at>s.planned_start);
  const done=tasks.filter(t=>t.state==='done');
  const active=shifts.filter(s=>s.arrived_at&&!s.departed_at);
  const leave=shifts.filter(s=>s.on_leave);
  const positive=feedback.filter(r=>r.response==='yes');
  const detail = panel('Göstəricinin detalları',element('p','Baxmaq üçün göstəricini seçin.'));
  const quota = element('div',null,'metrics');
  const showShifts = rows => table(['Əməkdaş','Növbənin başlanğıcı','Faktiki giriş','Faktiki çıxış','Gecikmə səbəbi'],
    rows.map(s=>[byId(members,s.member_id)?.full_name,date(s.planned_start),date(s.arrived_at),date(s.departed_at),byId(data.reasons,s.delay_reason)?.label]));
  const openTask = t => button(t.title,async()=>{
    const [events,reviews,proofs]=await Promise.all([
      read('task_events',q=>q.eq('task_id',t.id).order('created_at')),
      read('reviews',q=>q.eq('task_id',t.id).order('created_at')),
      read('proofs',q=>q.eq('task_id',t.id)),
    ]);
    detail.replaceChildren(element('h2',t.title),element('p',t.criterion),
      table(['Hadisə','Vaxt','Nəticə'],events.map(e=>[{
        start:'Başladı',complete:'İcra olundu',receive:'Təhvil alındı',approve:'Təsdiqləndi',
        substitute:'Əvəz edildi',block:'Maneə',resume:'Davam etdi',rework:'Düzəlişə qaytarıldı',
        extend:'Vaxt istədi',approve_time:'Vaxt verildi',reject_time:'Vaxt verilmədi',
      }[e.action]||e.action,date(e.created_at),({
        completed:'Tam icra',partial:'Qismən təhvil',accepted:'Qəbul edildi',accepted_with_issue:'Uyğunsuzluqla qəbul',
      })[e.details?.outcome]||byId(data.reasons,e.details?.reason)?.label||'—'])),
      ...reviews.map(review=>{
        const p=byId(proofs,review.proof_id);
        const block=panel(review.accepted?'Qəbul edildi':'Düzəlişə qaytarıldı',
          element('p',review.rating?'★'.repeat(review.rating):'Ulduz seçilməyib'));
        if (p && !p.deleted_at && new Date(p.expires_at)>new Date()) {
          block.append(button('Fotoya bax',async()=>{
            const seconds=Math.min(60,Math.floor((new Date(p.expires_at)-Date.now())/1000));
            if (seconds<1) throw new Error('Fotonun saxlanma müddəti bitib.');
            const signed=await result(client.storage.from('task-proofs').createSignedUrl(p.object_path,seconds));
            const img=element('img'); img.alt='Yoxlama fotosu'; img.src=signed.signedUrl;
            block.append(img); setTimeout(()=>img.remove(),seconds*1000);
          },'secondary'));
        } else if (p) block.append(element('p','Fotonun saxlanma müddəti bitib.'));
        return block;
      }),button('Geri',async()=>{await render();},'secondary'));
  },'link');
  const showTasks = rows => table(['Tapşırıq','İcraçı','Vəziyyət','İcra vaxtı'],rows.map(t=>
    [openTask(t),byId(members,t.member_id)?.full_name,title[t.state],date(t.completed_at)]));
  const percent = (count,total) => total ? count+'/'+total+' · '+Math.round(100*count/total)+'%' : '0 / 0';
  const metric=(name,value,view)=>quota.append(button(name+' · '+value,async()=>{
    detail.replaceChildren(element('h2',name),view());
  }));
  metric('Gecikmə',percent(late.length,shifts.filter(s=>!s.on_leave&&s.planned_start<=new Date().toISOString()).length),()=>showShifts(late));
  metric('Tamamlanma',percent(done.length,tasks.length),()=>showTasks(tasks));
  metric('Aktiv növbə',active.length,()=>showShifts(active));
  metric('İcazə',leave.length,()=>showShifts(leave));
  metric('Filial üzrə müştəri məmnuniyyəti',percent(positive.length,feedback.length),()=>table(['Rəy','Vaxt'],
    feedback.map(row=>[{yes:'Bəli',neutral:'Orta',no:'Xeyr'}[row.response],date(row.created_at)])));
  metric('Bonus','Qayda gözlənilir',()=>element('p','Bonus meyarları təsdiqləndikdən sonra hesablanacaq.'));
  const ticket = button('Müştəri rəy keçidi yarat',async()=>{
    const id=await rpc('issue_feedback_ticket',{branch});
    const a=element('a','Rəy ekranını aç'); a.href='./?feedback='+encodeURIComponent(id);
    a.target='_blank'; a.rel='noopener noreferrer';
    detail.replaceChildren(element('h2','Müştəri rəyi'),a);
  },'secondary');
  const filter=(name,label,kind,choices=[])=>{
    const control=field(name,label,kind,choices,false);
    control.querySelector('input,select').value=range[name]||'';
    return control;
  };
  return [form('',[filter('from','Başlanğıc tarix','date'),filter('to','Son tarix','date'),
    filter('department','Şöbə','select',options(data.departments)),
    filter('member','Əməkdaş','select',options(members.filter(m=>m.branch_id===branch),labelMember)),
  ],async v=>{
    if(v.from&&v.to&&v.from>v.to) throw new Error('Tarix sırası yanlışdır.');
    if(v.department&&v.member&&byId(members,v.member)?.department_id!==v.department) throw new Error('Əməkdaş seçilən şöbəyə aid deyil.');
    state.range=v; await render();
  },'Tarixləri tətbiq et'),quota,ticket,detail];
}

async function render() {
  const generation=++state.generation;
  if (!state.session) { login(); return; }
  app.setAttribute('aria-busy','true');
  const mustChange = await rpc('password_change_required');
  if (generation!==state.generation) return;
  if (mustChange) {
    nav.replaceChildren(button(kiosk?'Kilidlə':'Çıxış',logout,'secondary'));
    show(form('Şifrənizi yeniləyin',[
      field('password','Yeni şifrə · ən az 12 simvol','password'),
      field('confirm','Yeni şifrəni təkrarlayın','password'),
    ],async values=>{
      if (values.password!==values.confirm || values.password.length<12 ||
          new TextEncoder().encode(values.password).length>72) throw new Error('Yeni şifrələri yoxlayın.');
      await result(client.auth.updateUser({password:values.password}));
      await logout();
      notice.textContent='Şifrə yeniləndi. Yeni şifrə ilə daxil olun.';
    },'Şifrəni yenilə'));
    return;
  }
  const [platform,companies,branches,members]=await Promise.all([
    rpc('is_platform_admin'),read('companies',q=>q.order('name')),read('branches',q=>q.order('name')),
    read('members',q=>q.order('full_name')),
  ]);
  if (generation!==state.generation) return;
  if (kiosk && (platform || members.some(x=>x.user_id===state.session.user.id&&x.access_role!=='worker'))) {
    await logout(); notice.textContent='Rəhbər hesabı üçün şəxsi girişdən istifadə edin.'; return;
  }
  const my=members.filter(m=>m.user_id===state.session.user.id&&m.active);
  const own=my.map(m=>m.id);
  const branch=byId(branches,state.branch)?.id||branches[0]?.id||'';
  state.branch=branch;
  const manager=!kiosk&&my.some(m=>m.access_role!=='worker' &&
    (m.branch_id===branch||m.company_id===byId(branches,branch)?.company_id&&m.access_role==='owner'));
  const [reasons,departments,templates]=branch?await Promise.all([
    read('reasons',q=>q.eq('branch_id',branch).order('label')),
    read('departments',q=>q.eq('branch_id',branch).order('name')),
    manager?read('workflow_templates',q=>q.eq('branch_id',branch).order('name')):[],
  ]):[[],[],[]];
  if (generation!==state.generation) return;
  nav.replaceChildren();
  if (branch) nav.append(button('Bu gün',()=>go('today'),'secondary'));
  const manage=platform||manager||my.some(m=>m.access_role==='owner');
  if (manage) nav.append(button('Quruluş',()=>go('setup'),'secondary'));
  if (manager) nav.append(button('Hesabatlar',()=>go('reports'),'secondary'));
  nav.append(button(kiosk?'Kilidlə':'Çıxış',logout,'secondary'));
  const inSetup = manage&&(state.page==='setup'||!branch);
  const heading = inSetup?'Quruluş':manager&&state.page==='reports'?'Hesabatlar':manager?'Bu gün':
    my[0]?'Salam, '+my[0].full_name:'VitrinOps idarəetməsi';
  const content=[element('h1',heading)];
  if (my[0] && (manager || inSetup)) {
    content.push(element('p',my[0].full_name+' · '+title[my[0].access_role],'account-context'));
  }
  if (branches.length>1) {
    const branchPicker=field('branch','Filial','select',options(branches));
    const select=branchPicker.querySelector('select');
    select.value=branch;
    select.onchange=async()=>{
      state.branch=select.value; state.draft=[]; state.draftName=''; state.draftTemplate=''; state.schedule=[]; state.publishId=null; state.preset=''; state.range={};
      try { await render(); } catch(error) { notice.textContent=error.message; }
    };
    content.push(branchPicker);
  } else if (branch) content.push(element('p',byId(branches,branch).name,'subheading'));
  const data={platform,companies,branches,members,own,branch,manager,reasons,departments,templates};
  if (inSetup) content.push(...setup(data));
  else if (manager&&state.page==='reports') content.push(...await reports(data));
  else if (branch) content.push(...await today(data));
  else content.push(panel('Hesab filiala bağlanmayıb',element('p','Şirkət administratoruna müraciət edin.')));
  if (generation!==state.generation) return;
  show(...content);
  if (branch && state.page==='today') listenToBranch(branch);
  else stopLive();
  tick();
}

async function boot() {
  const ticket=args.get('feedback');
  if (ticket) {
    const [data]=await rpc('feedback_form',{ticket});
    if (!data) { show(panel('Rəy keçidinin vaxtı bitib')); return; }
    const goFeedback=(answer,reason=null)=>rpc('submit_feedback',{ticket,answer,reason}).then(()=>
      show(panel('Rəyiniz üçün təşəkkür edirik')));
    show(panel(data.branch_name,element('h1','Xidmətdən razı qaldınız?'),
      button('Bəli',()=>goFeedback('yes')),button('Orta',()=>goFeedback('neutral'),'secondary'),
      button('Xeyr',async()=>show(form('Səbəb seçə bilərsiniz',[
        field('reason','Səbəb','select',options(data.reasons,r=>r.label),false),
      ],v=>goFeedback('no',v.reason||null),'Göndər')),'secondary')));
    return;
  }
  state.session=(await result(client.auth.getSession())).session;
  await render();
}
boot().catch(error=>show(panel('Tətbiqi açmaq mümkün olmadı',element('p',error.message),
  button('Yenidən yoxla',boot))));
