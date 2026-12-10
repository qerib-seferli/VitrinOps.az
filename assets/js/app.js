import { addIcon, icon } from './ui.js?v=14';
import { presets } from './work-presets.js?v=14';
import { client, kiosk, rpc, read, add, result, provision, uploadProof, uploadAvatar, prepareBranchLogo, kioskFace } from './api.js?v=27';

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const branchBrand=document.querySelector('#branch-brand');
let brandVersion='';
const accountBar=document.querySelector('#account-bar');
const avatarURLs=new Map();
const args = new URLSearchParams(location.search);
const state = { publishId: null, preset: '', setupSection: '', session: null, page: 'today', branch: '', draft: [], deadline: 0, generation: 0 };
const title = {
  waiting: 'Gözləyir', doing: 'İcradadır', blocked: 'Maneə var', handoff: 'Təhvil gözlənilir',
  review: 'Yoxlanılır', done: 'Tamamlanıb', owner: 'Şirkət admini', branch_admin: 'Filial admini',
  manager: 'Müdir', shift_lead: 'Növbə administratoru', worker: 'İşçi',
};
const handoffKinds={stock:'Mal',invoice:'Qaimə',department:'Şöbə',cash:'Kassa',general:'Digər'};
const appealStatus={pending:'Gözləyir',upheld:'Qəbul edilib',rejected:'Rədd edilib'};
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

function eventName(action) {
  const actions={start:'Başladı',complete:'İcra olundu',receive:'Təhvil alındı',approve:'Təsdiqləndi',
    substitute:'Əvəz edildi',block:'Maneə',resume:'Davam etdi',rework:'Düzəlişə qaytarıldı',
    extend:'Vaxt istədi',approve_time:'Vaxt verildi',reject_time:'Vaxt verilmədi'};
  return actions[action]||action;
}

function element(tag, value, className) {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  if (className) el.className = className;
  return el;
}
function button(value, action, style = '') {
  const el = element('button', value, style);
  if (value==='Geri') el.prepend(icon('back'));
  el.type = 'button';
  el.onclick = () => run(el, action);
  return addIcon(el, value);
}
async function run(control, action) {
  control.disabled = true;
  notice.textContent = '';
  const localNotice=control.closest('dialog')?.querySelector('.dialog-message');
  if (localNotice) localNotice.textContent='';
  try {
    if (!navigator.onLine) throw new Error('Bağlantı yoxdur. Bağlantı bərpa olunanda yenidən cəhd edin.');
    await action();
  }
  catch (error) {
    (localNotice||notice).textContent=error.message;
    if (localNotice) control.closest('dialog').scrollTop=0;
  }
  finally { control.disabled = false; }
}
const departmentGroups={general:'Ümumi',sales:'Satış və zal',operations:'Əməliyyat və idarəetmə'};

function field(name, caption, kind = 'text', values = [], required = true) {
  const label = element('label', caption);
  const control = element(kind === 'select' ? 'select' : 'input');
  control.name = name;
  control.required = required;
  if (kind === 'select') {
    if (!required || !values.length) control.add(new Option('Seçin', ''));
    const groups=new Map();
    for (const [key,text,group] of values) {
      if (!group) {control.add(new Option(text,key));continue;}
      if (!groups.has(group)) {
        const optionGroup=element('optgroup');
        optionGroup.label=group;
        groups.set(group,optionGroup);
        control.append(optionGroup);
      }
      groups.get(group).append(new Option(text,key));
    }
  } else {
    control.type = kind;
    if (kind === 'file') control.accept = 'image/*';
    if (kind === 'checkbox') label.classList.add('check-field');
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
  f.noValidate=true;
  f.onsubmit = event => {
    event.preventDefault();
    if (submit.disabled) return;
    const inputs = Object.fromEntries(new FormData(f));
    run(submit, () => {
      const invalid=[...f.elements].find(control=>control.willValidate&&!control.validity.valid);
      if (invalid) {
        invalid.focus();
        const label=invalid.labels?.[0]?.firstChild?.textContent||'Xana';
        throw new Error('Xananı yoxlayın · '+label.trim());
      }
      return handler(inputs);
    });
  };
  return heading ? panel(heading, f) : f;
}
const networkStatus = element('div','Bağlantı yoxdur. Göndərmək üçün internetə qoşulun.','network-status status-danger');
networkStatus.setAttribute('role','status');
const updateNetwork = () => { networkStatus.hidden = navigator.onLine; };
addEventListener('online',updateNetwork);
addEventListener('offline',updateNetwork);
updateNetwork();
function show(...items) {
  app.replaceChildren(networkStatus,...items);
  app.setAttribute('aria-busy', 'false');
}
const referenceReads=new Map();
function reference(key,load) {
  const existing=referenceReads.get(key);
  if (existing && existing.expires>Date.now()) return existing.promise;
  const entry={expires:Infinity,promise:null};
  entry.promise=Promise.resolve().then(load).then(value=>{
    entry.expires=Date.now()+30000;
    return value;
  }).catch(error=>{
    if (referenceReads.get(key)===entry) referenceReads.delete(key);
    throw error;
  });
  referenceReads.set(key,entry);
  return entry.promise;
}
function go(page) { state.page = page; return render(); }
async function refresh(message = 'Saxlanıldı') { referenceReads.clear(); await render(); notice.textContent = message; }

const deviceStorage='vitrinops:kiosk-device';
const kioskAvatarCacheKey='vitrinops:kiosk-avatars:v1';
let idleMs=120000;
const kioskCountdown=element('span',null,'state-tag');
function cameraCheck() {
  return button('Kameranı yoxla',async()=>{
    const stream=await navigator.mediaDevices?.getUserMedia({video:true,audio:false});
    if (!stream) throw new Error('Bu cihazda kamera əlçatan deyil.');
    stream.getTracks().forEach(track=>track.stop());
    notice.textContent='Kamera açıldı. Cihaz kamera icazəsi verdi.';
  },'secondary');
}
function pairedDevice() {
  try {
    const saved=JSON.parse(localStorage.getItem(deviceStorage)||'null');
    return saved?.device&&saved?.device_secret?saved:null;
  } catch { return null; }
}
if (kiosk && location.hash.startsWith('#pair=')) {
  const [device,device_secret]=location.hash.slice(6).split('.');
  history.replaceState(null,'',location.pathname+location.search);
  if (/^[0-9a-f-]{36}$/i.test(device||'')&&/^[a-f0-9]{64}$/.test(device_secret||'')) {
    try {
      const previous=pairedDevice();
      if (previous?.device!==device || previous?.device_secret!==device_secret) {
        localStorage.removeItem(kioskAvatarCacheKey);
      }
      localStorage.setItem(deviceStorage,JSON.stringify({device,device_secret}));
    }
    catch { /* Browser blocks device storage. The usual sign-in stays available. */ }
  }
}
async function showFaceEnrollmentCode(worker) {
  const code=await rpc('issue_kiosk_face_enrollment',{employee:worker.id});
  if (!/^[0-9a-f]{24}$/.test(code)) throw new Error('Qeydiyyat kodu alınmadı.');
  const label=field('issued_face_code','Birdəfəlik qeydiyyat kodu','text');
  const input=label.querySelector('input');
  input.value=code;
  input.readOnly=true;
  input.autocomplete='off';
  const copied=element('p');
  copied.setAttribute('role','status');
  const content=element('div',null,'face-code-dialog');
  content.append(element('p','Kod 10 dəqiqə qüvvədədir və bir dəfə istifadə olunur.'),label,
    button('Kodu kopyala',async()=>{
      try {
        await navigator.clipboard.writeText(code);
        copied.textContent='Kod kopyalandı.';
      } catch {
        input.focus();
        input.select();
        copied.textContent='Kod seçildi. Kopyalamaq üçün Ctrl+C basın və ya toxunma menyusundan istifadə edin.';
      }
    }),copied);
  openDialog(worker.full_name+' · Üz qeydiyyatı kodu',content);
}

async function scanKioskFace(target, mode, credentials = {}, dialog = null) {
  const view=element('div',null,'face-scan');
  const enrollment=dialog?.lastElementChild;
  if (enrollment) enrollment.after(view);
  else dialog=openDialog('Üzlə giriş',view);
  const controller=new AbortController();
  const {signal}=controller;
  let stream, timer, cameraExpired=false;
  const stop=()=>stream?.getTracks().forEach(track=>track.stop());
  dialog.addEventListener('close',()=>{
    controller.abort();
    clearTimeout(timer);
    stop();
  },{once:true});
  const video=element('video');
  video.muted=true;
  video.playsInline=true;
  video.className='face-camera-preview';
  video.hidden=true;
  const status=element('p','Kamera hazırlanır…');
  status.setAttribute('role','status');
  const preview=element('div',null,'face-preview-wrap');
  const guide=element('div',null,'face-position-guide');
  guide.setAttribute('aria-hidden','true');
  preview.hidden=true;
  preview.append(video,guide);
  view.append(preview,status);

  function showFailure(error) {
    stop();
    if (signal.aborted || !dialog.open) return;
    const message=enrollment && error.code==='face_rejected'
      ? (error.details || 'Üz nümunəsi saxlanmadı. Üzünüzü işıqlandırın, kameraya yaxınlaşıb düz baxın və yenidən cəhd edin.')
      : error.code==='face_mismatch'
      ? 'Üz seçilmiş hesaba uyğun gəlmədi. Zəhmət olmasa, yalnız öz hesabınıza daxil olun.'
      : error.message;
    const warning=element('p',message,'face-login-warning');
    warning.setAttribute('role','alert');
    if (enrollment) {
      view.remove();
      enrollment.hidden=false;
      dialog.querySelector('.dialog-message').textContent=message;
      enrollment.querySelector('input[name=code]').focus();
      return;
    }
    view.replaceChildren(warning,button('Ad seçiminə qayıt',()=>dialog.close(),'secondary'));
    if (mode==='login') timer=setTimeout(()=>dialog.close(),4200);
  }

  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera bu cihazda əlçatan deyil.');
    let attempt=mode==='login'?await kioskFace({...target,action:'start',mode},signal):null;
    if (!dialog.open) return;
    if (enrollment) enrollment.hidden=true;
    status.textContent='Kamera açılır… Brauzer soruşarsa, kameraya icazə verin.';
    try {
      await Promise.race([
        (async()=>{
          const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640}},audio:false});
          if (cameraExpired || !dialog.open) {
            camera.getTracks().forEach(track=>track.stop());
            return;
          }
          stream=camera;
          video.srcObject=stream;
          preview.hidden=false;
          video.hidden=false;
          await video.play();
        })(),
        new Promise((_,reject)=>{
          timer=setTimeout(()=>{
            cameraExpired=true;
            reject(new Error('Kamera vaxtında açılmadı. Brauzerdə kamera icazəsini yoxlayıb yenidən cəhd edin.'));
          },12000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (!dialog.open) return;
    status.textContent=enrollment?'Üzünüzü çərçivəyə yerləşdirin və kameraya düz baxın.':'Kameraya düz baxın. Kadrda yalnız sizin üzünüz görünsün.';
    let submitting=false;
    const confirm=button(mode==='login'?'Üzümü təsdiqlə':'Üz nümunəsini saxla',async()=>{
      if (submitting || !dialog.open || video.readyState<2) return;
      submitting=true;
      confirm.disabled=true;
      clearTimeout(timer);
      try {
        const canvas=element('canvas');
        const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
        canvas.width=Math.round(video.videoWidth*scale);
        canvas.height=Math.round(video.videoHeight*scale);
        const context=canvas.getContext('2d');
        const captureFrame=quality=>{
          context.drawImage(video,0,0,canvas.width,canvas.height);
          return canvas.toDataURL('image/jpeg',quality).split(',')[1];
        };
        const payload={frame:captureFrame(0.76)};
        if (enrollment) {
          status.textContent='Qeydiyyat kodu yoxlanılır…';
          attempt=await kioskFace({...target,...credentials,action:'start',mode},signal);
          if (!dialog.open) return;
        } else stop();
        status.textContent=enrollment?'Üz nümunəsi yoxlanılır və saxlanılır…':'Üz yoxlanılır…';
        const verified=await kioskFace({...target,...credentials,action:'finish',challenge:attempt.challenge,...payload},signal);
        if (!dialog.open) return;
        if (enrollment) {
          stop();
          preview.hidden=true;
          status.textContent='Üz nümunəsi uğurla saxlanıldı.';
          confirm.replaceWith(button('Ad seçiminə qayıt',()=>dialog.close()));
          return;
        }
        dialog.querySelector('.dialog-close').disabled=true;
        dialog.addEventListener('cancel',event=>event.preventDefault());
        const {session}=await result(client.auth.setSession({
          access_token:verified.access_token,refresh_token:verified.refresh_token,
        }));
        dialog.close();
        state.session=session;
        state.deadline=Date.now()+idleMs;
        rememberKioskWorker(target.device, target.employee);
        void playVoiceClip('welcome');

        await go('today');
      } catch (error) {
        dialog.querySelector('.dialog-close').disabled=false;
        if (enrollment && error.code==='face_rejected' && dialog.open) {
          status.textContent=error.details||'Üz nümunəsi saxlanmadı. Yenidən cəhd edin.';
          confirm.textContent='Yenidən çək və saxla';
          submitting=false;
          return;
        }
        showFailure(error);
      }
    });
    view.append(confirm);
    if (mode==='login') timer=setTimeout(()=>confirm.click(),1800);
  } catch (error) {
    showFailure(error.name==='NotAllowedError'?new Error('Kamera icazəsi verilməyib.'):error);
  }
}

async function selectKioskWorker(target,worker) {
  const status=await kioskFace({...target,action:'status'});
  if (!status.enabled || !status.configured) throw new Error('Bu planşetdə üzlə giriş hələ aktiv deyil. Filial admininə müraciət edin.');
  if (status.enrolled) return scanKioskFace(target,'login');
  const codeField=field('code','Birdəfəlik qeydiyyat kodu');
  const codeInput=codeField.querySelector('input');
  codeInput.autocomplete='off';
  codeInput.autocapitalize='off';
  codeInput.spellcheck=false;
  const enrollment=form('',[
    codeField,
    field('consent','Ortaq planşetdə giriş üçün üz nümunəmin şifrələnmiş formada saxlanmasına razıyam.','checkbox'),
  ], values=>{
    if (values.consent!=='on') throw new Error('Qeydiyyat üçün razılığınızı təsdiqləyin.');
    const code=values.code.trim().toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(code)) {
      codeInput.focus();
      throw new Error('Filial admininin kopyaladığı 24 simvolluq üz qeydiyyatı kodunu daxil edin.');
    }
    return scanKioskFace(target,'enroll',{code,consent:true},dialog);
  },'Kameranı aç');
  const dialog=openDialog(worker.full_name+' · Üz qeydiyyatı',enrollment);
  enrollment.prepend(element('p','Filial adminindən Ortaq planşetlər bölməsində sizin adınıza yaradılan kodu alın.'));
}

function recentKioskWorkers(device) {
  const stored=localPreference('vitrinops:kiosk-recent:'+device);
  try {
    const ids=JSON.parse(stored);
    return Array.isArray(ids)?ids:[];
  } catch { return []; }
}

function rememberKioskWorker(device, employee) {
  const others=recentKioskWorkers(device).filter(id=>id!==employee);
  localPreference('vitrinops:kiosk-recent:'+device,JSON.stringify([employee,...others].slice(0,30)));
}

function kioskPicker(screen,pair) {
  const generation=state.generation;
  const host=panel('Əməkdaş seçin',element('p','Siyahı yüklənir…'));
  screen.append(host);
  Promise.all([rpc('kiosk_roster',pair),rpc('kiosk_idle_minutes',pair)]).then(([rows,minutes])=>{
    idleMs=(Number.isInteger(minutes)&&minutes>=1&&minutes<=5?minutes:2)*60000;
    if (generation!==state.generation||!screen.isConnected) return;
    const choices=element('div',null,'kiosk-roster');
    const search=field('worker_search','Əməkdaş axtarın','search',[],false);
    const searchInput=search.querySelector('input');
    searchInput.oninput=()=>{
      const needle=searchInput.value.trim().toLocaleLowerCase('az');
      for (const item of choices.children) item.hidden=!item.textContent.toLocaleLowerCase('az').includes(needle);
    };
    const recent=recentKioskWorkers(pair.device);
    const order=new Map(recent.map((id,index)=>[id,index]));
    rows.sort((a,b)=>(order.get(a.member_id)??recent.length)-(order.get(b.member_id)??recent.length));
    const avatars=new Map();
    for (const worker of rows) {
      const item=button('',async()=>{
        const target={...pair,employee:worker.member_id};
        await selectKioskWorker(target,worker);
      },'secondary');
      const picture=avatar(null,worker.full_name);
      avatars.set(worker.member_id,picture);
      item.append(picture,element('span',worker.full_name,'kiosk-worker-name'));
      choices.append(item);
    }
    host.replaceChildren(element('h2','Adınızı seçin.'),
      ...(rows.length?[search,choices]:[element('p','Bu filialda aktiv işçi yoxdur.')]));
    void fillKioskAvatars(choices,pair,avatars);

  }).catch(error=>{
    if (generation!==state.generation||!screen.isConnected) return;
    host.replaceChildren(element('p',error.message),button('Yenidən yoxla',async()=>login(),'secondary'));
  });

}

const kioskAvatarLifetime=15*60*1000;
const kioskAvatarMissLifetime=60*1000;

function isKioskAvatar(jpeg) {
  return typeof jpeg==='string' && jpeg.length<=134000 && /^[A-Za-z0-9+/]+={0,2}$/.test(jpeg);
}

function readKioskAvatarCache(device) {
  try {
    const saved=JSON.parse(localPreference(kioskAvatarCacheKey));
    if (saved?.device===device && saved.entries && typeof saved.entries==='object') return saved.entries;
  } catch { /* Use the network if stored data is unavailable. */ }
  return {};
}

function saveKioskAvatarCache(device,entries) {
  const recent=Object.entries(entries).sort(([,a],[,b])=>b.until-a.until);
  const bounded={};
  let remaining=1_800_000;
  for (const [id,entry] of recent) {
    const size=(entry.jpeg?.length||0)+100;
    if (size>remaining) continue;
    bounded[id]=entry;
    remaining-=size;
  }
  localPreference(kioskAvatarCacheKey,JSON.stringify({device,entries:bounded}));
}

async function fillKioskAvatars(choices,pair,avatars) {
  const stored=readKioskAvatarCache(pair.device);
  const entries={};
  const missing=[];
  const now=Date.now();
  for (const [id,picture] of avatars) {
    const entry=stored[id];
    if (entry?.until>now && (entry.jpeg===null || isKioskAvatar(entry.jpeg))) {
      entries[id]=entry;
      if (entry.jpeg) loadAvatarImage(picture,'data:image/jpeg;base64,'+entry.jpeg);
    } else missing.push(id);
  }
  if (Object.keys(stored).length!==Object.keys(entries).length) saveKioskAvatarCache(pair.device,entries);
  for (let offset=0;offset<missing.length && choices.isConnected;offset+=10) {
    const employees=missing.slice(offset,offset+10);
    try {
      const data=await kioskFace({...pair,action:'avatars',employees});
      if (!choices.isConnected) return;
      for (const id of employees) {
        const received=data.avatars?.[id];
        const jpeg=isKioskAvatar(received)?received:null;
        entries[id]={jpeg,until:Date.now()+(jpeg?kioskAvatarLifetime:kioskAvatarMissLifetime)};
        if (jpeg) loadAvatarImage(avatars.get(id),'data:image/jpeg;base64,'+jpeg);
      }
      saveKioskAvatarCache(pair.device,entries);
    } catch (error) { console.warn('Planşet avatarları yüklənmədi',error.message); }
  }
}

function login() {
  showBranchBrand(null);
  accountBar.replaceChildren(...(kiosk?[soundButton()]:[]));
  document.body.dataset.mode='login';
  document.body.classList.toggle('kiosk-login',kiosk);
  nav.replaceChildren();
  const heading = kiosk ? 'Ortaq cihazda giriş' : 'Şəxsi hesaba daxil olun';
  const entry = form(heading, [
    field('email','E-poçt','email'), field('password','Şifrə','password'),
  ], async values => {
    const { session } = await result(client.auth.signInWithPassword(values));
    state.session = session;
    state.deadline = Date.now() + 120000;
    await go('today');
  }, 'Daxil ol');
  const password=entry.querySelector('input[name=password]');
  password.autocomplete='current-password';
  entry.querySelector('input[name=email]').autocomplete='username';
  const wrapper=element('span',null,'password-control');
  password.before(wrapper);
  const eye=iconButton('Şifrəni göstər','eye',()=>{
    const visible=password.type==='password';
    password.type=visible?'text':'password';
    eye.replaceChildren(icon(visible?'eyeOff':'eye'));
    eye.title=visible?'Şifrəni gizlət':'Şifrəni göstər';
    eye.setAttribute('aria-label',eye.title);
    eye.setAttribute('aria-pressed',String(visible));
  });
  eye.setAttribute('aria-pressed','false');
  wrapper.append(password,eye);
  const other = element('a', kiosk ? 'Şəxsi giriş' : 'Ortaq cihaz rejimi');
  other.href = kiosk ? './' : './?kiosk=1';
  const screen=element('div',null,'login-screen');
  const pair=kiosk?pairedDevice():null;
  screen.append(element('h1',kiosk?'Ortaq planşet':'Giriş'),
    element('p',kiosk?'Davam etmək üçün əməkdaş seçin.':'Növbələrinizə və tapşırıqlarınıza daxil olun.'));
  if (pair) kioskPicker(screen,pair);
  else if (!kiosk) screen.append(entry);
  else screen.append(panel('Planşet qoşulmayıb',element('p','Filial admininin yaratdığı qoşulma keçidini bu cihazda açın.')));
  if (!kiosk) screen.append(other);
  show(screen);
}
async function logout() {
  referenceReads.clear();
  state.generation++;
  stopLive();
  state.session = null;
  accountBar.replaceChildren();
  avatarURLs.clear();
  stopVoiceClip();
  window.speechSynthesis?.cancel();
  warned.clear();
  state.branch = '';
  state.staffMember = '';
  state.platformCompany = '';
  state.scheduleWeek = 0;
  state.setupSection = '';
  state.draft = [];
  state.draftName = '';
  state.draftTemplate = '';
  state.publishId = null;
  state.preset = '';
  state.deadline = 0;
  show(panel('Sessiya bağlanır…'));
  if (kiosk) {
    const leaving=client.auth.signOut({scope:'local'}).catch(console.error);
    login();
    await leaving;
  } else {
    try { await result(client.auth.signOut({ scope:'local' })); }
    finally { login(); }
  }
}
if (kiosk) {
  for (const event of ['pointerdown','keydown']) document.addEventListener(event, () => {
    if (state.session && Date.now() < state.deadline) state.deadline = Date.now() + idleMs;
  });
  addEventListener('pagehide', () => { state.session = null; state.generation++; });
  addEventListener('pageshow', event => { if (event.persisted) logout().catch(console.error); else tick(); });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) tick();});
}
let liveChannel;
let branchLiveConnected=false;
let liveKey = '';
let lastLiveRefresh;
let pendingLiveUpdate = false;
function stopLive() {
  clearTimeout(lastLiveRefresh);
  pendingLiveUpdate = false;
  branchLiveConnected=false;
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
    .on('postgres_changes', {event:'INSERT',schema:'public',table:'feedback',filter:'branch_id=eq.'+branch},refreshFeedbackChart)
    .subscribe(status=>{
      if (liveKey!==nextKey) return;
      branchLiveConnected=status==='SUBSCRIBED';
      if (branchLiveConnected) refreshFeedbackChart();
    });
}
function updateLive() {
  if (!navigator.onLine || !pendingLiveUpdate || !['today','shifts','notifications','results','chain','handoffs','quality'].includes(state.page) || !state.session || document.hidden) return;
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
  if (!navigator.onLine || !state.session || !['today','shifts','notifications','results','chain','handoffs','quality'].includes(state.page) || !state.branch || document.hidden ||
      app.getAttribute('aria-busy')==='true' || app.contains(document.activeElement)) return;
  render().catch(error=>{notice.textContent=error.message;});
},30000);

const warned = new Set();
function localPreference(key,value) {
  try {
    if (value!==undefined) localStorage.setItem(key,value);
    else return localStorage.getItem(key);
  } catch { /* The preference remains usable for the current page. */ }
}
const soundKey='vitrinops:sound:'+(kiosk?'kiosk':'personal');
let sound=localPreference(soundKey)==='on';
let audio;
function kioskDeadline() {
  const expires=Number(state.session?.expires_at)*1000;
  return Number.isFinite(expires)&&expires>0?Math.min(state.deadline,expires):state.deadline;
}
function playTone() {
  if (!audio || audio.state!=='running') return;
  const oscillator=audio.createOscillator(), gain=audio.createGain();
  gain.gain.value=.12;
  oscillator.frequency.value=660;
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime+.24);
}
function iconButton(label,shape,action,style='') {
  const control=button('',action,'secondary icon-button '+style);
  control.setAttribute('aria-label',label);
  control.title=label;
  control.append(icon(shape));
  return control;
}
function loadAvatarImage(box,url) {
  const img=element('img');
  img.alt='';
  img.onload=()=>box.replaceChildren(img);
  img.src=url;
}

function avatar(member,name=member?.full_name||'') {
  const box=element('span',name.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join(''),'workspace-avatar');
  box.setAttribute('aria-hidden','true');
  const path=member?.avatar_path;
  if (!path) return box;
  let cached=avatarURLs.get(path);
  if (!cached || cached.until<Date.now()) {
    const promise=result(client.storage.from('vo-avatars').createSignedUrl(path,3600));
    cached={until:Date.now()+3500000,promise};
    avatarURLs.set(path,cached);
  }
  cached.promise.then(({signedUrl})=>loadAvatarImage(box,signedUrl)).catch(()=>{if (avatarURLs.get(path)===cached) avatarURLs.delete(path);});
  return box;
}
function memberName(member) {
  const label=element('span',null,'member-name');
  if (member) label.append(avatar(member),element('span',member.full_name));
  else label.textContent='—';
  return label;
}
function photoPicker(name,caption,required=false,kind='image') {
  const label=field(name,caption,'file',[],required);
  const input=label.querySelector('input');
  const surface=element('span',null,'file-picker-surface');
  const prompt=kind==='pdf'?'PDF seçin':'Şəkil seçin';
  const filename=element('span',prompt);
  surface.append(icon(kind==='pdf'?'task':'photo'),filename);
  input.addEventListener('change',()=>{filename.textContent=input.files[0]?.name||prompt;});
  label.classList.add('photo-picker');
  label.append(surface);
  return label;
}
const pendingLogos=new Map();
function loadBranchLogo(branch) {
  const key='vo-logo:'+branch.id;
  const version=branch.logo_version;
  const valid=data=>typeof data==='string'&&data.startsWith('data:image/jpeg;base64,');
  try {
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if (saved?.version===version&&valid(saved.data)) return Promise.resolve(saved.data);
  } catch {}
  const requestKey=key+':'+version;
  if (pendingLogos.has(requestKey)) return pendingLogos.get(requestKey);
  const request=rpc('get_branch_logo',{branch:branch.id,version}).then(data=>{
    if (!valid(data)) return null;
    try {localStorage.setItem(key,JSON.stringify({version,data}));} catch {}
    return data;
  }).finally(()=>pendingLogos.delete(requestKey));
  pendingLogos.set(requestKey,request);
  return request;
}

function branchLogo(branch) {
  const badge=element('span',null,'branch-logo');
  badge.setAttribute('aria-hidden','true');
  badge.append(icon('branch'));
  if (branch.logo_version) loadBranchLogo(branch).then(data=>{
    if (!data) return;
    const img=element('img');
    img.alt='';
    img.onload=()=>badge.replaceChildren(img);
    img.src=data;
  }).catch(()=>{});
  return badge;
}

function showBranchBrand(branch) {
  const version=branch?branch.id+':'+(branch.logo_version||'')+':'+branch.name:'';
  if (version===brandVersion) return;
  brandVersion=version;
  branchBrand.replaceChildren();
  branchBrand.hidden=!branch;
  if (branch) branchBrand.append(branchLogo(branch),element('strong',branch.name));
}

function showAccount(me,platform) {
  const identity=JSON.stringify([state.session.user.id,me?.id,me?.full_name,me?.access_role,me?.avatar_path,platform]);
  if (accountBar.firstElementChild?.dataset.accountIdentity===identity) return;
  const profile=me&&!kiosk?button('',()=>{
    const previous=me.avatar_path;
    openDialog('Profil şəkli',form('',[photoPicker('photo','Profil rəsmi',true)],async ({photo})=>{
      const path=await uploadAvatar(photo,state.session.user.id);
      if (previous && previous!==path) {
        await client.storage.from('vo-avatars').remove([previous]).catch(console.error);
        avatarURLs.delete(previous);
      }
      await refresh('Profil şəkli saxlandı');
    }));
  },'secondary account-chip'):element('div',null,'account-chip');
  if (me) {
    const info=element('span',null,'account-info');
    info.append(element('strong',me.full_name),element('small',title[me.access_role]));
    profile.append(avatar(me),info);
  }
  else profile.append(element('span',platform?'Sistem administratoru':state.session.user.email||'Hesab'));
  if (me&&!kiosk) profile.title='Profil şəklini dəyiş';
  profile.dataset.accountIdentity=identity;
  accountBar.replaceChildren(profile,soundButton(),iconButton(kiosk?'Kilidlə':'Çıxış',kiosk?'lock':'logout',logout));
}

const voiceClips={
  welcome:new URL('../audio/welcome-az.mp3',import.meta.url),
  enabled:new URL('../audio/sound-on-az.mp3',import.meta.url),
};
const decodedClips=new Map();
let voiceSource;
let voiceRequest=0;

function stopVoiceClip() {
  voiceRequest++;
  if (voiceSource) {
    voiceSource.stop();
    voiceSource.disconnect();
    voiceSource=undefined;
  }
}

async function playVoiceClip(name) {
  if (!sound) return;
  stopVoiceClip();
  const request=voiceRequest;
  try {
    resumeAudio();
    if (!audio) return;
    if (!decodedClips.has(name)) {
      decodedClips.set(name,fetch(voiceClips[name]).then(response=>{
        if (!response.ok) throw new Error('Səs faylı yüklənmədi.');
        return response.arrayBuffer();
      }).then(bytes=>audio.decodeAudioData(bytes)).catch(error=>{
        decodedClips.delete(name);
        throw error;
      }));
    }
    const buffer=await decodedClips.get(name);
    if (!sound || voiceRequest!==request || audio.state!=='running') return;
    const source=audio.createBufferSource();
    source.buffer=buffer;
    source.connect(audio.destination);
    source.onended=()=>{
      if (voiceSource===source) {
        source.disconnect();
        voiceSource=undefined;
      }
    };
    source.start();
    voiceSource=source;
  } catch (error) {
    console.warn('VitrinOps səsi səsləndirilmədi',error.message);
  }
}

function soundButton() {
  const speaker=iconButton('Səsi aç','muted',()=>{
    sound=!sound;
    localPreference(soundKey,sound?'on':'off');
    update();
    if (!sound) {
      stopVoiceClip();
      window.speechSynthesis?.cancel();
    } else void playVoiceClip('enabled');
  });
  function update() {
    speaker.replaceChildren(icon(sound?'volume':'muted'));
    speaker.title=sound?'Səsi bağla':'Səsi aç';
    speaker.setAttribute('aria-label',speaker.title);
    speaker.setAttribute('aria-pressed',String(sound));
  }
  update();
  return speaker;
}

function resumeAudio() {
  if (!sound) return;
  const Context=window.AudioContext||window.webkitAudioContext;
  if (Context) {
    audio ||= new Context();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
  }
}
document.addEventListener('click',resumeAudio,{capture:true,passive:true});
document.addEventListener('keydown',resumeAudio);

function tick() {
  if (kiosk && state.session && Date.now() >= kioskDeadline()) {
    logout().then(()=>{ notice.textContent='Sessiya bağlandı. Növbəniz davam edir.'; }).catch(console.error);
    return;
  }
  if (kiosk && state.session) {
    const seconds=Math.max(0,Math.ceil((kioskDeadline()-Date.now())/1000));
    kioskCountdown.textContent='Sessiya · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  document.querySelectorAll('[data-clock]').forEach(el => {
    const elapsed = Math.floor((Date.now() - Number(el.dataset.clock))/1000);
    const seconds = Math.abs(elapsed);
    const time = [Math.floor(seconds/60), seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    el.textContent = elapsed < 0 ? time : 'Gecikir · ' + time;
    if (elapsed >= 0 && el.dataset.alert && !warned.has(el.dataset.alert) && sound) {
      warned.add(el.dataset.alert);
      const voice=window.speechSynthesis?.getVoices()?.find(v=>v.lang.toLowerCase().startsWith('az'));
      if (voice && el.dataset.speech) {
        const utterance=new SpeechSynthesisUtterance(el.dataset.speech);
        utterance.voice=voice;
        utterance.lang=voice.lang;
        window.speechSynthesis.speak(utterance);
        return;
      }
      playTone();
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

function disclosure(label, ...children) {
  const details = element('details',null,'setup-disclosure');
  details.append(addIcon(element('summary',label),label),...children);
  return details;
}
function workerActions(shift, reasons, currentBreak, handoff, people) {
  const selectors = category => options(reasons.filter(r=>r.category===category && r.active), r=>r.label);
  const act = (op, reason) => rpc('shift_action', { shift:shift.id, operation:op, reason:reason||null }).then(()=>refresh());
  const head = panel(shift.on_leave?'İcazədəsiniz':shift.departed_at?'Növbə tamamlanıb':
    currentBreak?'Fasilədəsiniz':shift.arrived_at?'Aktiv növbə':'Növbəyə başla',
    element('p',date(shift.planned_start)+' — '+date(shift.planned_end)));
  head.classList.add('shift-card');
  if (shift.on_leave || shift.departed_at) return head;
  if (!shift.arrived_at) {
    const start = Date.now() > Date.parse(shift.planned_start) ?
      form('',[field('reason','Gecikmə səbəbi','select',selectors('delay'))],v=>act('arrive',v.reason),'İşə başladım') :
      button('İşə başladım',()=>act('arrive'));
    (start.querySelector('button') || start).classList.add('primary-action');
    head.append(start);
    return head;
  }
  if (shift.planned_break_start && shift.planned_break_end) {
    head.append(element('p','Planlaşdırılan fasilə · '+date(shift.planned_break_start)+' — '+date(shift.planned_break_end)));
  }
  if (currentBreak) {
    head.append(element('p','Fasilə başladı · '+date(currentBreak.started_at)),
      button('İşə qayıtdım',()=>act('break_end'),'primary-action'));
  } else if (shift.planned_break_start && Date.now()>Date.parse(shift.planned_break_start)) {
    head.append(disclosure('Fasiləyə çıxıram',form('',[field('reason','Fasilə səbəbi','select',selectors('break'))],
      v=>act('break_start',v.reason),'Fasiləni başlat')));
  } else head.append(button('Fasiləyə çıxıram',()=>act('break_start'),'secondary'));
  const send=(recipient,note)=>rpc('send_shift_handoff',{shift:shift.id,recipient,note}).then(()=>refresh(
    recipient?'Növbə təhvilə göndərildi':'Təhvil sorğusu ləğv edildi'));
  if (handoff) {
    head.append(element('p',(byId(people,handoff.recipient_id)?.full_name||'Təhvil alan')+' · '+
      (handoff.accepted_at?'Qəbul edib':'Qəbul gözlənilir')));
    if (!handoff.accepted_at) head.append(button('Təhvil sorğusunu ləğv et',()=>send(null,''),'secondary'));
  }
  if (!handoff?.accepted_at) {
    head.append(disclosure('Növbəni təhvil ver',form('',[
      field('recipient','Təhvil alan','select',options(people.filter(m=>m.id!==shift.member_id),m=>m.full_name)),
      field('note','Açıq işlər və növbəyə dair qeyd','text',[],false),
      field('confirmed','Açıq işləri və şöbənin vəziyyətini yoxladım','checkbox'),
    ],v=>send(v.recipient,v.note),'Təhvil ver')));
  }
  if (!handoff || handoff.accepted_at) head.append(disclosure('Növbəni bitir',form('',[
    ...(Date.now()<Date.parse(shift.planned_end)?[field('reason','Erkən çıxış səbəbi','select',selectors('early'))]:[]),
    field('confirmed','Növbənin bağlanmasını təsdiqləyirəm','checkbox'),
  ],v=>act('depart',v.reason),'Növbəni bitir')));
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
  const status=element('span',title[task.state],'state-tag'+(task.state==='blocked'?' status-danger':''));
  const header=element('div',null,manager?'task-context':'task-context workspace-context');
  header.append(icon('task'),element('h2',task.title),status);
  const p=panel('',header,element('p',task.criterion),memberName(byId(members,task.member_id)));

  if (!manager) p.classList.add('worker-card');
  if (task.state === 'doing' && task.due_at) p.append(clock(task.due_at, ownTask ? task.id : '',
    (byId(members,task.member_id)?.full_name||'') + ', ' + task.title + ' tapşırığının vaxtı keçib.'));
  if (task.reason_id) p.append(element('p', byId(reasons,task.reason_id)?.label));
  if (task.state==='waiting') {
    const waitingOn=data.availability.get(task.id)||0;
    if (waitingOn) p.append(element('p','Əvvəlki addımların təsdiqi gözlənilir · '+waitingOn));
    else if (new Date(task.available_at)>new Date()) p.append(element('p','Açılır · '+date(task.available_at)));
    else if (ownTask) p.append(button('İşə başla',()=>call('start'),'primary-action'));
  }
  if (ownTask && task.state==='doing') {
    p.append(task.recipient_id ?
      form('',[
        field('kind','Təhvil növü','select',translated(handoffKinds)),
        field('outcome','Təhvilin nəticəsi','select',[['completed','Tam təhvil'],['partial','Qismən təhvil']]),
        field('checked','Təhvil edilənləri yoxladım','checkbox'),
        field('pending','Açıq məsələ var','checkbox',[],false),
      ],v=>rpc('confirm_handoff',{task:task.id,operation:'complete',outcome:v.outcome,kind:v.kind,
        checks:{contents_checked:v.checked==='on',pending_items:v.pending==='on'}}).then(()=>refresh()),'Təhvil ver') :
      button('İcra olundu',()=>confirmWork('complete','completed'),'primary-action'),
      disclosure('Maneə var', form('', [field('reason','Maneə','select',selector('obstacle'))],
        v=>call('block',{reason:v.reason}),'Maneəni bildir')),
      disclosure('Əlavə vaxt', form('', [
        field('minutes','Əlavə vaxt','select',[[5,'+5 dəqiqə'],[10,'+10 dəqiqə']]),
        field('reason','Səbəb','select',selector('extension')),
      ],v=>call('extend',{reason:v.reason,minutes:Number(v.minutes)}),'Sorğu göndər')));
    const request=requests.find(x=>x.task_id===task.id);
    if (request) p.append(element('span',request.minutes+' dəqiqəlik sorğu cavab gözləyir','state-tag status-warning'));
  }
  if (task.state==='handoff' && own.includes(task.recipient_id)) p.append(form('Təhvili qəbul et',[
    field('checked','Göndərilənləri və açıq məsələləri yoxladım','checkbox'),
    field('outcome','Qəbulun nəticəsi','select',[
      ['accepted','Uyğundur'],['accepted_with_issue','Uyğunsuzluq var'],
    ]),
  ],v=>rpc('confirm_handoff',{task:task.id,operation:'receive',outcome:v.outcome}).then(()=>refresh()),'Qəbulu təsdiqlə'));
  if (manager && task.state==='blocked') p.append(button('İcranı davam etdir',()=>call('resume')));
  if (manager && ['waiting','doing','blocked'].includes(task.state)) {
    p.append(disclosure('Əvəzləmə',form('', [
      field('target','Əvəz edən əməkdaş','select',options(members.filter(m=>m.branch_id===task.branch_id && m.active &&
        ![task.member_id,task.reviewer_id,task.recipient_id].includes(m.id)),labelMember)),
      field('reason','Əvəzləmə səbəbi','select',selector('substitution')),
    ],v=>call('substitute',v),'Əvəzlə')));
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
      field('checked','Tapşırığın keyfiyyət meyarını yoxladım','checkbox'),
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
  const onBreak=new Map(breaks.map(b=>[b.shift_id,b]));
  const todayShifts = shifts.filter(s=>new Date(s.planned_start).getTime()<dayStart+86400000 && new Date(s.planned_end).getTime()>dayStart);
  const mine = shifts.filter(s=>own.includes(s.member_id) && (
    (s.arrived_at && !s.departed_at) || todayShifts.includes(s)));
  if (manager && state.page==='chain') return chainView(data,tasks,requests,availability);
  if (manager && state.page==='handoffs') return handoffView(data,tasks,requests,availability);
  if (manager && state.page==='quality') {
    return [columns(panel('Yoxlama gözləyir',...tasks.filter(t=>t.state==='review')
      .map(t=>taskCard(t,{...data,requests,availability}))),panel('Etirazlar',...await appeals(data)))];
  }
  let handoffCards=[];
  let shiftsUI=[];
  if (kiosk || (!manager && (state.page==='shifts'||!mine.some(s=>s.arrived_at&&!s.departed_at&&!s.on_leave)))) {
    const [handoffs,people]=await Promise.all([
      read('shift_handoffs',q=>q.eq('branch_id',branch).order('sent_at',{ascending:false}).limit(100)),
      rpc('shift_handoff_people',{branch}),
    ]);
    shiftsUI=mine.map(s=>workerActions(s,reasons,onBreak.get(s.id),handoffs.find(h=>h.shift_id===s.id),people));
    handoffCards=handoffs.filter(h=>!h.accepted_at&&own.includes(h.recipient_id)).map(h=>
      panel('Növbə təhvilini qəbul et',element('p',byId(people,h.sender_id)?.full_name+' · '+date(h.sent_at)),
        element('p',h.note),form('',[field('confirmed','Açıq işlər və növbə vəziyyəti ilə tanış oldum','checkbox')],
          ()=>rpc('accept_shift_handoff',{shift:h.shift_id}).then(()=>refresh('Təhvil təsdiqləndi')),'Qəbul et')));
  }
  if (!manager && state.page==='shifts') return shiftsUI.length||handoffCards.length?[...handoffCards,...shiftsUI]:[panel('Bu gün üçün növbə planı yoxdur')];
  const list = [];
  if (manager) {
    const metrics=element('div',null,'metrics dashboard-metrics');
    const arrivals=panel('Gələnlər');
    const attendance=element('div');
    arrivals.append(attendance);
    const now=Date.now();
    const status=s=>s.on_leave?'İcazədə':s.departed_at?'Növbəni bitirib':s.arrived_at?
      (onBreak.has(s.id)?'Fasilədə':'İşdə'):
      now>=Date.parse(s.planned_end)?'Gəlməyib':now>Date.parse(s.planned_start)?'Gecikir':'Gözlənilir';
    const roster=(filter=null)=>{
      const rows=todayShifts.filter(s=>filter?status(s)===filter:s.arrived_at)
        .sort((a,b)=>Date.parse(a.arrived_at||a.planned_start)-Date.parse(b.arrived_at||b.planned_start));
      attendance.replaceChildren(...(rows.length?rows.map(s=>{
        const employee=byId(members,s.member_id);
        return personRow(employee?.full_name||'Əməkdaş',employee?.job_title||date(s.planned_start),
          element('span',s.arrived_at?timeOf(s.arrived_at):status(s),'state-tag'),true,employee);
      }):[element('p','Bu görünüşdə növbə qeydi yoxdur.')]));
    };
    roster();
    let picked='';
    for (const [label,shape,tone] of [
      ['İşdə','people',''],['Gecikir','clock','status-warning'],['Fasilədə','clock',''],['İcazədə','calendar',''],
    ]) {
      const card=button('',()=>{
        picked=picked===label?'':label;
        roster(picked||null);
        for (const item of metrics.children) item.setAttribute('aria-pressed',String(item===card&&Boolean(picked)));
      },'metric-card '+tone);
      card.setAttribute('aria-pressed','false');
      card.append(icon(shape),element('strong',todayShifts.filter(s=>status(s)===label).length),element('span',label));
      metrics.append(card);
    }
    const pending=tasks.filter(t=>t.state==='handoff');
    const reviews=tasks.filter(t=>t.state==='review');
    const blocked=tasks.filter(t=>t.state==='blocked');
    const oversight=panel('Nəzarət tələb edənlər',
      personRow('Gözləyən təhvillər',pending.length+' tapşırıq',button('Təhvillər',()=>go('handoffs'),'secondary'),false),
      personRow('Keyfiyyət yoxlaması',reviews.length+' tapşırıq',button('Keyfiyyət',()=>go('quality'),'secondary'),false),
      personRow('Açıq maneələr',blocked.length+' tapşırıq',button('Bax',()=>{
        app.querySelector('.active-tasks')?.scrollIntoView({block:'start'});
      },'secondary'),false));
    if (!blocked.length) oversight.lastElementChild.querySelector('button').hidden=true;
    list.push(metrics,columns(arrivals,oversight));

  }
  if (!manager && (kiosk || !mine.some(s=>s.arrived_at&&!s.departed_at&&!s.on_leave))) list.push(...handoffCards,...shiftsUI);
  if (!tasks.length) list.push(panel('Açıq iş yoxdur',element('p','Yeni tapşırıq təyin olunanda burada görünəcək.')));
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
    if (manager && name==='İcra və maneələr') cards.classList.add('active-tasks');
    if (!manager && name==='İcra və maneələr') {
      const [current,...rest]=cards.children;
      list.push(current);
      if (rest.length) list.push(disclosure('Digər aktiv işlər',...rest));
    } else list.push(panel(name,cards));
  }
  return list;
}

async function chainView(data,tasks,requests,availability) {
  const runs=await read('workflow_runs',q=>q.eq('branch_id',data.branch).order('created_at',{ascending:false}).limit(30));
  const toolbar=actions(button('İş şablonları',()=>go('templates'),'secondary'));
  if (!runs.length) return [toolbar,panel('İş zənciri yoxdur')];
  const all=await read('tasks',q=>q.in('run_id',runs.map(r=>r.id)).order('step_key').limit(1000));
  return [toolbar,...runs.map(run=>{
    const steps=all.filter(t=>t.run_id===run.id).sort((a,b)=>a.step_key.localeCompare(b.step_key,'az',{numeric:true}));
    const progress=element('ol',null,'workflow-steps');
    steps.forEach(t=>{
      const step=element('li',null,'workflow-step');
      step.append(element('strong',t.title),memberName(byId(data.members,t.member_id)),
        element('span',title[t.state],'state-tag'+(t.state==='blocked'?' status-danger':t.state==='handoff'?' status-warning':'')));
      progress.append(step);
    });
    const open=tasks.filter(t=>t.run_id===run.id);
    return panel(run.title,element('p',date(run.created_at)),progress,
      ...(open.length?[disclosure('Açıq addımlar',...open.map(t=>taskCard(t,{...data,requests,availability})))]:[]));
  })];
}
async function handoffView(data,tasks,requests,availability) {
  const records=await read('shift_handoffs',q=>q.eq('branch_id',data.branch).order('sent_at',{ascending:false}).limit(50));
  const shifts=panel('Növbə təhvilləri',records.length?table(['Verən','Alan','Göndərildi','Qəbul','Qeyd'],
    records.map(h=>[memberName(byId(data.members,h.sender_id)),memberName(byId(data.members,h.recipient_id)),
      date(h.sent_at),h.accepted_at?date(h.accepted_at):'Gözlənilir',h.note])):element('p','Növbə təhvili yoxdur.'));
  const pending=tasks.filter(t=>t.state==='handoff'||t.state==='review');
  return [shifts,panel('Təhvil və keyfiyyət yoxlaması',...(pending.length?
    pending.map(t=>taskCard(t,{...data,requests,availability})):[element('p','Gözləyən əməliyyat yoxdur.')]))];
}

function employeeWizard(profileFields, roleFields, submit) {
  const wizard=element('div',null,'onboarding');
  const steps=element('div',null,'stepper');
  const panes=[element('fieldset'),element('fieldset'),element('fieldset')];
  const stepNames=['Profil','Vəzifə və səlahiyyət','Giriş və təsdiq'];
  const summary=element('p');
  const entry=form('',[steps,...panes],submit,'Əməkdaşı yarat');
  const create=entry.querySelector('button[type=submit]');
  let current=0;
  for (let i=0;i<panes.length;i++) {
    panes[i].append(element('legend',stepNames[i]));
    steps.append(element('span',stepNames[i]));
  }
  panes[0].append(...profileFields);
  panes[1].append(...roleFields);
  panes[2].append(summary,element('p','Əməkdaş şəxsi cihazda ilk giriş zamanı ilkin şifrəsini yeniləyir. Ortaq planşetdə giriş üçün admin əvvəlcə işçinin üz qeydiyyatını tamamlayır. Sonra işçi adını seçib kameraya baxır.'));
  const back=button('Geri',async()=>move(current-1),'secondary');
  const next=button('Davam et',async()=>{
    for (const control of panes[current].querySelectorAll('input,select')) {
      if (!control.checkValidity()) {
        control.focus();
        throw new Error('Xananı yoxlayın · '+control.labels?.[0]?.firstChild?.textContent.trim());
      }
    }
    move(current+1);
  });
  entry.append(back,next);
  entry.addEventListener('submit',event=>{
    if (current<2) {
      event.preventDefault();
      event.stopImmediatePropagation();
      next.click();
    }
  },true);
  function move(index) {
    current=index;
    for (let i=0;i<panes.length;i++) {
      panes[i].hidden=i!==index;
      steps.children[i].setAttribute('aria-current',i===index?'step':'false');
    }
    summary.textContent=entry.elements.full_name.value+' · '+entry.elements.access_role.selectedOptions[0].textContent;
    back.hidden=index===0;
    next.hidden=index===2;
    create.hidden=index!==2;
  }
  const password=entry.elements.password;
  password.minLength=12;
  password.autocomplete='new-password';
  move(0);
  wizard.append(entry);
  return wizard;
}

function weeklyPlan(data,openShift) {
  const area=panel('Həftəlik növbə və davamiyyət');
  const navRow=element('div',null,'week-nav');
  const label=element('span');
  const rows=element('div');
  const tabs=actions();
  for (const [key,caption] of [['plan','Plan'],['attendance','Davamiyyət'],['leave','İcazələr']]) {
    tabs.append(button(caption,()=>{mode=key;return load();},'secondary'));
  }
  const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',dateStyle:'short'});
  const shortDate={format(value) {
    const baku=new Date(+value+4*3600000);
    const days=['Baz','B.e.','Ç.a.','Çər','C.a.','Cüm','Şən'];
    const months=['yan','fev','mar','apr','may','iyn','iyl','avq','sen','okt','noy','dek'];
    return days[baku.getUTCDay()]+' · '+baku.getUTCDate()+' '+months[baku.getUTCMonth()];
  }};
  const clockFormat=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const dayMs=86400000;
  const now=new Date(dayFormat.format(new Date())+'T00:00:00+04:00');
  const bakuWeekday=new Date(+now+4*3600000).getUTCDay();
  const monday=+now-((bakuWeekday+6)%7)*dayMs;
  let offset=state.scheduleWeek||0;
  let mode='plan';
  let request=0;
  async function load() {
    const id=++request;
    state.scheduleWeek=offset;
    [...tabs.children].forEach((item,index)=>item.setAttribute('aria-pressed',String(['plan','attendance','leave'][index]===mode)));
    const first=monday+offset*7*dayMs;
    const days=Array.from({length:7},(_,i)=>new Date(first+i*dayMs));
    label.textContent=shortDate.format(days[0])+' — '+shortDate.format(days[6]);
    rows.replaceChildren(element('p','Yüklənir…'));
    try {
      const shifts=await read('shifts',q=>q.eq('branch_id',data.branch).lt('planned_start',new Date(first+7*dayMs).toISOString())
        .gt('planned_end',days[0].toISOString()).order('planned_start').limit(1000));
      if (id!==request) return;
      if (mode!=='plan') {
        const filtered=shifts.filter(s=>mode==='leave'?s.on_leave:!s.on_leave);
        rows.replaceChildren(filtered.length?table(['Əməkdaş','Plan','Giriş','Çıxış'],filtered.map(s=>[
          memberName(byId(data.members,s.member_id)),date(s.planned_start),date(s.arrived_at),date(s.departed_at),
        ])):element('p','Bu həftə üçün qeyd yoxdur.'));
        return;
      }
      const people=data.members.filter(m=>m.branch_id===data.branch&&
        (m.active&&!m.archived_at||shifts.some(s=>s.member_id===m.id))).map(m=>m.id);
      const schedule=table(['Əməkdaş',...days.map(day=>shortDate.format(day))],people.map(id=>[
        memberName(byId(data.members,id)),...days.map(day=>{
          const matches=shifts.filter(row=>row.member_id===id&&Date.parse(row.planned_start)<+day+dayMs&&Date.parse(row.planned_end)>+day);
          const cell=element('div');
          for (const row of matches) {
            const state=row.on_leave?'İcazə':row.departed_at?'Bitib':row.arrived_at?
              'Giriş '+clockFormat.format(new Date(row.arrived_at)):'';
            const text=clockFormat.format(new Date(row.planned_start))+'–'+clockFormat.format(new Date(row.planned_end));
            const caption=text+(state?' · '+state:'');
            cell.append(row.arrived_at?element('div',caption,'state-tag'):
              button(caption,()=>openShift(id,dayFormat.format(day),row),'secondary shift-edit'));
          }
          const dateKey=dayFormat.format(day);
          if (!matches.length && byId(data.members,id)?.active) {
            const addShift=button('+',()=>openShift(id,dateKey),'secondary calendar-add');
            addShift.setAttribute('aria-label',(byId(data.members,id)?.full_name||'Əməkdaş')+' · '+dateKey+' · Növbə əlavə et');
            cell.append(addShift);
          }
          return cell;
        }),
      ]));
      schedule.classList.add('week-table');
      rows.replaceChildren(people.length?schedule:element('p','Bu həftə üçün dərc edilmiş növbə yoxdur.'));
    } catch (error) {
      if (id===request) rows.replaceChildren(element('p',error.message));
    }
  }
  navRow.append(button('Əvvəlki',async()=>{offset--;await load();},'secondary'),label,
    button('Növbəti',async()=>{offset++;await load();},'secondary'));
  navRow.append(button('Bu həftə',()=>{offset=0;return load();},'secondary'),button('+ Növbə əlavə et',()=>openShift(null,dayFormat.format(new Date(monday+offset*7*dayMs)))));
  const toolbar=element('div',null,'schedule-toolbar');
  toolbar.append(tabs,navRow);
  area.append(toolbar,rows);
  return {area,load};
}

const timeOf=value=>new Intl.DateTimeFormat('az-AZ',{
  timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
}).format(new Date(value));

function personRow(name,description,status,showAvatar=true,member=null) {
  const line=element('div',null,'workspace-row');
  const label=element('div');
  label.append(element('strong',name),element('small',description));
  if (showAvatar) line.append(avatar(member,name));
  line.append(label,status);
  return line;
}
function columns(left,right) {
  const layout=element('div',null,'workspace-columns');
  layout.append(left,right);
  return layout;
}
function actions(...controls) {
  const bar=element('div',null,'action-group');
  bar.append(...controls);
  return bar;
}
function openDialog(caption,content) {
  const dialog=element('dialog',null,'workspace-dialog');
  const heading=element('h2',caption);
  heading.id='dialog-heading';
  dialog.setAttribute('aria-labelledby',heading.id);
  const bar=actions(heading,iconButton('Bağla','close',()=>dialog.close(),'dialog-close'));
  bar.classList.add('dialog-header');
  const message=element('p',null,'dialog-message');
  message.setAttribute('role','alert');
  dialog.append(bar,message,content);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  app.append(dialog);
  dialog.showModal();
  return dialog;
}
function statusBadge(active) {
  return element('span',active?'Aktiv':'Passiv','state-tag '+(active?'badge-active':'badge-inactive'));
}
function personButton(member,action) {
  const control=button('',action,'link');
  control.append(avatar(member),element('span',labelMember(member)));
  control.classList.add('member-name');
  return control;
}
function askConfirmation(message) {
  return new Promise(resolve=>{
    const cancel=button('Ləğv et',()=>dialog.close(),'secondary');
    const accept=button('Təsdiqlə',()=>{
      resolve(true);
      dialog.close();
    },'danger');
    const box=element('div');
    box.append(element('p',message),actions(cancel,accept));
    const dialog=openDialog('Təsdiq tələb olunur',box);
    dialog.addEventListener('close',()=>resolve(false),{once:true});
  });
}
const todayInBaku=()=>new Date(Date.now()+4*3600000).toISOString().slice(0,10);
const money=value=>Number(value).toFixed(2).replace('.',',')+' AZN';
function prefillInput(control,value) {
  control.querySelector('input,select,textarea').value=value??'';
  return control;
}
function contractFields(existing,scopeName) {
  const amount=prefillInput(field('amount','Aylıq xidmət haqqı (AZN)','number'),existing?.monthly_azn);
  amount.querySelector('input').step='.01';
  amount.querySelector('input').min='0';
  const terms=element('label','Müqavilə mətni');
  const content=element('textarea');
  content.name='terms';
  content.required=true;
  content.maxLength=8000;
  content.rows=6;
  content.value=existing?.terms||('VitrinOps xidmət müqaviləsi · '+scopeName+
    '\nXidmət: VitrinOps platformasına giriş və əməliyyatların idarə edilməsi.'+
    '\nTərəflər, müddət, ödəniş qaydası, dəstək və xitam şərtləri: tərəflərin razılaşmasına əsasən doldurulur.');
  terms.append(content);
  return [amount,prefillInput(field('starts','Başlama tarixi','date'),existing?.starts_on||todayInBaku()),terms];
}
function editContract(company,branch,existing) {
  const name=branch?.name||company.name;
  const pdf=photoPicker('pdf','Müqavilə PDF-i · maksimum 10 MB',false,'pdf');
  pdf.querySelector('input').accept='application/pdf,.pdf';
  const paid=prefillInput(field('paid','Qeyd edilmiş ödəniş (AZN)','number'),existing?.paid_azn??0);
  paid.querySelector('input').step='.01';
  paid.querySelector('input').min='0';
  const editor=form('',[...contractFields(existing,name),paid,pdf],async v=>{
    let document=null;
    if (v.pdf.size) {
      if (v.pdf.size>10485760 || await v.pdf.slice(0,5).text()!=='%PDF-') throw new Error('10 MB-dan kiçik PDF sənədi seçin.');
      document=state.session.user.id+'/'+crypto.randomUUID()+'.pdf';
      await result(client.storage.from('vo-contracts').upload(document,v.pdf,{contentType:'application/pdf'}));
    }
    await rpc('save_service_contract',{company:company.id,branch:branch?.id??null,amount:Number(v.amount),
      terms_text:v.terms,starts:v.starts,paid:Number(v.paid),document});
    await refresh('Müqavilə saxlandı');
  });
  const body=element('div');
  if (existing?.pdf_path) {
    body.append(button('PDF-i aç',async()=>{
      const {signedUrl}=await result(client.storage.from('vo-contracts').createSignedUrl(existing.pdf_path,120));
      const link=element('a','Müqavilə PDF-ini aç');
      link.href=signedUrl;
      link.target='_blank';
      link.rel='noopener noreferrer';
      body.prepend(link);
      link.focus();
    },'secondary'));
  }
  body.append(editor);
  openDialog('Müqavilə · '+name,body);
}
function createStructure(company=null) {
  const heading=company?'Yeni filial':'Yeni şirkət';
  openDialog(heading,form('',[field('name',company?'Filialın adı':'Şirkətin adı'),
    ...(company?[photoPicker('logo','Filial loqosu')]:[]),
    ...contractFields(null,company?'Filial':'Şirkət')],async v=>{
    const values={operation:company?'create_branch':'create_company',company:company?.id??null,
      label:v.name,amount:Number(v.amount),terms_text:v.terms,starts:v.starts};
    const id=company?await rpc('save_branded_branch',{...values,branch:null,enabled:true,
      image_data:await prepareBranchLogo(v.logo)}):await rpc('platform_structure',values);
    state.platformCompany=company?.id??id;
    await refresh(company?'Filial yaradıldı':'Şirkət yaradıldı');
  },'Yarat və müqaviləni saxla'));
}
function platformView(data) {
  const {subscriptions}=data;
  const companies=data.companies.filter(c=>!c.archived_at);
  const list=panel('Şirkətlər');
  const detail=panel('Şirkətin məlumatları');
  const search=field('query','Şirkət axtar','search',[],false);
  const results=element('div');
  const labels={trial:'Sınaq',active:'Aktiv',past_due:'Gecikmiş',cancelled:'Ləğv edilib'};
  const select=()=>{
    const current=byId(companies,state.platformCompany)||companies[0];
    if (!current) {
      detail.replaceChildren(element('h2','Şirkət seçilməyib'),element('p','İlk şirkəti yaratmaq üçün siyahının üstündəki düymədən istifadə edin.'));
      return;
    }
    state.platformCompany=current.id;
    const sub=subscriptions.find(x=>x.company_id===current.id);
    const getContract=branch=>data.contracts.find(c=>c.company_id===current.id&&(c.branch_id??null)===branch);
    const contract=getContract(null);
    const branchRows=data.branches.filter(b=>b.company_id===current.id&&!b.archived_at);
    const archive=async branch=>{
      const entity=branch||current;
      if (!await askConfirmation(entity.name+' arxivlənsin? Tarixçə saxlanacaq.')) return;
      await rpc('platform_structure',{operation:branch?'archive_branch':'archive_company',company:current.id,branch:branch?.id??null});
      await refresh(branch?'Filial arxivləndi':'Şirkət arxivləndi');
    };
    const branchList=panel('Filiallar');
    branchList.append(button('+ Yeni filial',()=>createStructure(current)));
    for (const branch of branchRows) {
      const agreement=getContract(branch.id);
      const row=personRow(branch.name,agreement?money(agreement.monthly_azn)+' / ay':'Müqavilə qeydi yoxdur',
        statusBadge(branch.active),false);
      row.prepend(branchLogo(branch));
      const card=element('div',null,'platform-branch-card');
      card.append(row,actions(button('Redaktə et',()=>openDialog('Filialı redaktə et',form('',[
          prefillInput(field('name','Filialın adı'),branch.name),photoPicker('logo','Filial loqosu'),
          prefillInput(field('active','Vəziyyət','select',[[true,'Aktiv'],[false,'Passiv']]),String(branch.active)),
        ],async v=>{
          await rpc('save_branded_branch',{operation:'edit_branch',company:current.id,branch:branch.id,label:v.name,enabled:v.active==='true',amount:null,terms_text:null,starts:null,image_data:await prepareBranchLogo(v.logo)});
          await refresh('Filial yeniləndi');
        })),'secondary'),button('Müqavilə',()=>editContract(current,branch,agreement),'secondary'),
        button('Sil',()=>archive(branch),'danger')));
      branchList.append(card);
    }
    const summary=element('div',null,'workspace-context');
    summary.append(icon('branch'),element('strong',current.name),
      statusBadge(current.active));
    const openPlan=()=>openDialog('Abunə planı',form('',[
      field('plan_name','Paketin adı'),field('status','Vəziyyət','select',translated(labels)),
      field('period_end','Müddətin sonu','date',[],false),
    ],async values=>{
      await add('company_subscriptions',{...values,company_id:current.id,period_end:values.period_end||null});
      await refresh('Abunə qeydi saxlandı');
    }));
    const openAdmin=()=>openDialog('İlk şirkət admini',form('',[
      field('full_name','Ad və soyad'),field('email','E-poçt','email'),
      field('password','İlkin şifrə · ən az 12 simvol','password'),
    ],async values=>{
      await provision({...values,company_id:current.id,access_role:'owner'});
      await refresh('Şirkət admini yaradıldı');
    },'Admin yarat'));
    detail.replaceChildren(summary,element('h2','Abunə vəziyyəti'),
      element('p',sub?sub.plan_name+' · '+labels[sub.status]:'Abunə qeydi yoxdur'),
      element('p',sub?.period_end?'Müddətin sonu · '+sub.period_end:''),
      element('p',contract?money(contract.monthly_azn)+' / ay · ödəniş '+money(contract.paid_azn):'Müqavilə qeydi yoxdur'),
      actions(button('Planı dəyiş',openPlan),button('İlk admini yarat',openAdmin,'secondary'),
        button('Müqavilə',()=>editContract(current,null,contract),'secondary'),button('Şirkəti sil',()=>archive(),'danger'),
        button(current.active?'Deaktiv et':'Aktiv et',()=>{
          openDialog('Şirkətin vəziyyəti',form('',[
            field('confirmed',current.name+' üçün vəziyyət dəyişikliyini təsdiqləyirəm','checkbox'),
          ],async()=>{
            await result(client.from('companies').update({active:!current.active}).eq('id',current.id));
            await refresh();
          }));
        },'secondary')),branchList);
  };
  const showCompanies=()=>{
    const needle=search.querySelector('input').value.trim().toLocaleLowerCase('az');
    const visible=companies.filter(c=>!c.archived_at&&c.name.toLocaleLowerCase('az').includes(needle));
    results.replaceChildren(visible.length?table(['Şirkət','Vəziyyət','Paket'],visible.map(c=>[
      button(c.name,()=>{state.platformCompany=c.id;select();showCompanies();},'link company-choice'+(state.platformCompany===c.id?' selected':'')),
      statusBadge(c.active),
      subscriptions.find(x=>x.company_id===c.id)?.plan_name,
    ])):element('p','Şirkət tapılmadı.'));
  };
  search.querySelector('input').addEventListener('input',showCompanies);
  list.append(actions(search,button('+ Yeni şirkət',()=>createStructure())),results);
  select();
  showCompanies();
  const workspace=columns(list,detail);
  workspace.classList.add('platform-workspace');
  return workspace;
}

function setup(data) {
  const { platform, companies, branch, members, branches, departments, templates, manager } = data;
  const sections = new Map();
  let week;
  const section = (label,...items) => {
    if (!sections.has(label)) sections.set(label,[]);
    sections.get(label).push(...items);
  };
  const view = () => {
    if (state.page==='setup' && manager) for (const key of ['Filiallar','Əməkdaşlar','Növbələr','Ortaq planşetlər','İş şablonları']) sections.delete(key);
    if (!sections.size) return [];
    const requested=setupPages[state.page];
    const selected=sections.has(requested)?requested:sections.has(state.setupSection)?state.setupSection:sections.keys().next().value;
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
      content.replaceChildren(...(requested?[]:[element('h2',label,'section-title')]),...sections.get(label));
      if (label==='Növbələr') week?.load();
    };
    for (const label of sections.keys()) {
      const tab=button(label,async()=>select(label),'secondary');
      tab.setAttribute('aria-controls',content.id);
      menu.append(tab);
    }
    select(selected);
    if (!requested) layout.append(menu);
    else layout.classList.add('direct-section');
    layout.append(content);
    return [layout];
  };
  const company = byId(branches,branch)?.company_id;
  const ownerCompanies = companies.filter(c=>members.some(m=>data.own.includes(m.id) && m.company_id===c.id && m.access_role==='owner'));
  if (ownerCompanies.length) {
    const labels={trial:'Sınaq',active:'Aktiv',past_due:'Gecikmiş',cancelled:'Ləğv edilib'};
    const rows=data.subscriptions.filter((item,index,list)=>list.findIndex(s=>s.company_id===item.company_id)===index);
    const area=panel('Abunə vəziyyəti',
      rows.length?table(['Şirkət','Paket','Vəziyyət','Müddətin sonu'],rows.map(item=>[
        byId(companies,item.company_id)?.name,item.plan_name,labels[item.status],item.period_end,
      ])):element('p','Abunə qeydi yoxdur.'));
    area.prepend(element('p','Burada şirkətin VitrinOps istifadə paketi, vəziyyəti və bitmə tarixi göstərilir. Paketi sistem administratoru idarə edir.'));
    section('Xidmət paketi',area);
  }
  if (ownerCompanies.length) section('Filiallar',panel('Şirkətin filialları',
    table(['Filial','Vəziyyət'],branches.filter(b=>ownerCompanies.some(c=>c.id===b.company_id))
      .map(b=>[b.name,statusBadge(b.active!==false)]))));
  if (ownerCompanies.length) {
    const jobs=panel('Şirkət vəzifələri',form('',[
      field('company_id','Şirkət','select',options(ownerCompanies)),
      field('name','Vəzifənin adı'),
    ],async v=>{await add('company_job_titles',v);await refresh('Vəzifə saxlandı');},'Vəzifə əlavə et'));
    for (const job of data.jobTitles.filter(j=>ownerCompanies.some(c=>c.id===j.company_id))) {
      const entry=element('details',null,'setup-disclosure');
      const nameField=field('name','Vəzifənin adı');
      nameField.querySelector('input').value=job.name;
      const update=async patch=>{
        await result(client.from('company_job_titles').update(patch).eq('id',job.id));await refresh();
      };
      entry.append(element('summary',job.name+' · '+(job.active?'Aktiv':'Deaktiv')),
        form('',[nameField],v=>update(v),'Adı saxla'),
        button(job.active?'Deaktiv et':'Aktiv et',()=>update({active:!job.active}),'secondary'));
      jobs.append(entry);
    }
    section('Vəzifələr',jobs);
  }
  if (!branch || !manager) return view();
  const owner = ownerCompanies.some(c=>c.id===company);
  const branchAdmin = members.some(m=>data.own.includes(m.id) && m.branch_id===branch && m.access_role==='branch_admin');
  const canManage = owner || branchAdmin;
  if (canManage) {
    const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
    const showLink=(device,secret)=>{
      const url=new URL('./?kiosk=1',location.href);
      url.hash='pair='+device+'.'+secret;
      const input=field('pair_url','Planşetə göndəriləcək keçid','url');
      const control=input.querySelector('input');
      control.value=url.href;
      control.readOnly=true;
      const body=element('div');
      body.append(input,button('Keçidi kopyala',async()=>{
        try {await navigator.clipboard.writeText(url.href);}
        catch {control.focus();control.select();}
      }));
      openDialog('Cihaz qoşulma keçidi',body);
    };
    const devices=panel('Planşetin giriş ayarları',
      element('p','Əməkdaş seçildikdən sonra şəxsi şifrə və ya cihazda aktiv edilmiş üz təsdiqi ilə giriş.'),cameraCheck(),form('',[
      field('name','Cihazın adı'),
    ],async v=>{
      const device_secret=key();
      const device=await rpc('create_kiosk',{branch,device_name:v.name,device_secret});
      referenceReads.delete('devices:'+branch);
      await render();
      showLink(device,device_secret);
    },'Qoşulma keçidi yarat'));
    const workers=members.filter(m=>m.branch_id===branch&&m.active&&!m.archived_at&&m.access_role==='worker');
    if (workers.length) devices.append(button('Üz qeydiyyatı kodu',()=>{
      const workerField=field('employee','Əməkdaş','select',workers.map(m=>[m.id,m.full_name]));
      const picker=openDialog('Üz qeydiyyatı üçün əməkdaş seçin',form('',[workerField],async values=>{
        await showFaceEnrollmentCode(byId(workers,values.employee));
        picker.close();
      },'Kod yarat'));
    },'secondary'));
    for (const item of data.devices.filter(d=>d.branch_id===branch&&!d.archived_at)) {
      const manage=(operation,values={})=>rpc('manage_kiosk',{device:item.id,operation,...values});
      const row=panel('',personRow(item.name,'Kilid · '+(item.idle_minutes||2)+' dəqiqə',statusBadge(item.active),false));
      const timeout=field('minutes','Fəaliyyətsizlikdən sonra kilid','select',[1,2,3,4,5].map(n=>[n,n+' dəqiqə']));
      timeout.querySelector('select').value=String(item.idle_minutes||2);
      if (item.active) row.append(form('',[timeout],async v=>{
        await rpc('set_kiosk_idle_minutes',{device:item.id,minutes:Number(v.minutes)});
        await refresh('Kilid vaxtı saxlandı');
      },'Müddəti saxla'));
      const deviceActions=actions();
      deviceActions.classList.add('kiosk-device-actions');
      if (typeof item.face_enabled==='boolean') deviceActions.append(
        element('span',item.face_enabled?'Üzlə giriş aktivdir':'Üzlə giriş söndürülüb','state-tag'),
        button(item.face_enabled?'Üzlə girişi söndür':'Üzlə girişi aktiv et',async()=>{
          await rpc('set_kiosk_face_enabled',{device:item.id,enabled:!item.face_enabled});
          await refresh(item.face_enabled?'Üzlə giriş söndürüldü.':'Üzlə giriş aktiv edildi.');
        },'secondary'));
      deviceActions.append(button('Keçidi göstər',async()=>{
        const secret=await manage('copy');
        if (secret) {showLink(item.id,secret);return;}
        if (!await askConfirmation('Köhnə keçidi bərpa etmək üçün yeni açar yaradılmalıdır. Planşeti yeni keçidlə yenidən qoşun.')) return;
        showLink(item.id,await manage('rotate',{new_secret:key()}));
      },'secondary'),button('Adı dəyiş',()=>openDialog('Cihazın adını dəyiş',form('',[
        prefillInput(field('name','Cihazın adı'),item.name),
      ],async v=>{await manage('rename',{device_name:v.name});await refresh();})),'secondary'),
      button(item.active?'Deaktiv et':'Aktiv et',async()=>{
        await manage('status',{enabled:!item.active});await refresh();
      },item.active?'secondary':''),
      button('Sil',async()=>{
        if (!await askConfirmation('Bu cihaz və qoşulma açarı ləğv edilsin?')) return;
        await manage('archive');await refresh('Cihaz silindi');
      },'danger'));
      row.append(deviceActions);
      devices.append(row);
    }
    section('Ortaq planşetlər',devices);
  }
  const activeDepartments = departments.filter(d=>!d.archived_at);
  const departmentPanel = panel('Şöbələr');
  const prefill = (control, value) => {
    control.querySelector('input,select').value = value ?? '';
    return control;
  };
  const jobTitleField=(name,caption,value='',required=true)=>{
    const control=prefill(field(name,caption,'text',[],required),value);
    const list=element('datalist');
    list.id='jobs-'+name;
    for (const item of data.jobTitles.filter(x=>x.active&&x.company_id===company)) {
      list.append(new Option(item.name,item.name));
    }
    for (const name of ['Satıcı','Kassir','Baş kassir','Anbardar','Mal qəbul edən','Şöbə rəhbəri','Nəzarətçi']) {
      if (![...list.options].some(option=>option.value===name)) list.append(new Option(name,name));
    }
    control.querySelector('input').setAttribute('list',list.id);
    control.append(list);
    return control;
  };
  if (activeDepartments.length && !canManage) {
    departmentPanel.append(table(['Şöbə','Qrup'],activeDepartments.map(d=>[d.name,departmentGroups[d.group_key]||departmentGroups.general])));
  } else if (!activeDepartments.length) departmentPanel.append(element('p','Bu filialda şöbə yaradılmayıb.'));
  if (canManage) {
    departmentPanel.append(form('Yeni şöbə',[field('name','Şöbə adı'),field('group_key','Qrup','select',translated(departmentGroups))],async v=>{
      await add('departments',{...v,branch_id:branch}); await refresh();
    }));
    for (const [key,caption] of translated(departmentGroups)) {
      const groupDepartments=activeDepartments.filter(d=>(d.group_key||'general')===key);
      if (!groupDepartments.length) continue;
      const group=panel(caption);
      for (const d of groupDepartments) {
      const edit=element('details',null,'setup-disclosure');
      const rename=form('',[prefill(field('name','Şöbənin adı'),d.name)],async v=>{
        await rpc('edit_grouped_department',{department:d.id,new_name:v.name,new_group:v.group}); await refresh();
      },'Adı saxla');
      const category=prefill(field('group','Qrup','select',translated(departmentGroups)),d.group_key||'general');
      rename.insertBefore(category,rename.querySelector('[type=submit]'));
      rename.append(button('Şöbəni sil',async()=>{
        if (!await askConfirmation(d.name+' şöbəsini siyahıdan silmək istəyirsiniz?')) return;
        await rpc('change_department',{department:d.id}); await refresh('Şöbə silindi');
      },'danger'));
      edit.append(element('summary',d.name),rename);
        group.append(edit);
      }
      departmentPanel.append(group);
    }
  }
  section('Şöbələr',departmentPanel);
  const branchMembers = members.filter(m=>m.branch_id===branch && !m.archived_at);
  const roles = translated(title).filter(([key])=>[
    ...(owner?['branch_admin']:[]),'manager','shift_lead','worker',
  ].includes(key));
  const departmentOptions = activeDepartments.map(d=>[d.id,d.name,departmentGroups[d.group_key]||departmentGroups.general]);
  const staff = panel('Filial heyəti');
  const staffProfile=panel('Əməkdaş profili');
  const manageable = canManage?branchMembers.filter(m=>!data.own.includes(m.id) && roles.some(([role])=>role===m.access_role)):[];
  const selected = byId(branchMembers,state.staffMember)||branchMembers[0];
  const profileAvailable=selected&&manageable.includes(selected);
  if (selected) staffProfile.append(personRow(selected.full_name,selected.job_title||title[selected.access_role],
    statusBadge(selected.active),true,selected),
    element('p',byId(departments,selected.department_id)?.name||'Şöbə təyin edilməyib'));
  else staffProfile.append(element('p','Əməkdaş qeydi yoxdur.'));
  const roster=element('div');
  const staffSearch=field('staffSearch','Əməkdaş axtar','search',[],false);
  staff.append(staffSearch,roster);
  const inactive=element('details',null,'setup-disclosure inactive-staff');
  const renderRoster=()=>{
    const query=staffSearch.querySelector('input').value.trim().toLocaleLowerCase('az');
    roster.replaceChildren();
  for (const active of [true,false]) {
    const rows=branchMembers.filter(m=>m.active===active&&labelMember(m).toLocaleLowerCase('az').includes(query));
    const heading=(active?'Aktiv':'Deaktiv')+' · '+rows.length;
    const group=active?roster:inactive;
    if (active) group.append(element('h3',heading));
    else {
      inactive.replaceChildren(element('summary',heading));
      roster.append(inactive);
    }
    if (rows.length) {
      const list=table(['Ad və soyad','Səlahiyyət','Şöbə'],rows.map(m=>[
        personButton(m,async()=>{state.staffMember=m.id;await render();}),title[m.access_role],byId(departments,m.department_id)?.name,
      ]));
      if (!active) list.classList.add('inactive-roster');
      group.append(list);
    }
  }
  };
  staffSearch.querySelector('input').addEventListener('input',renderRoster);
  renderRoster();
  if (!branchMembers.length) staff.append(element('p','Bu filialda əməkdaş yoxdur.'));
  if (canManage) {
    const newAccount=element('details',null,'setup-disclosure');
    newAccount.append(element('summary','Yeni əməkdaş hesabı'),employeeWizard([
      field('full_name','Ad və soyad'),field('email','E-poçt','email'),
      field('password','İlkin şifrə · ən az 12 simvol','password'),
    ],[
      jobTitleField('job_title','Vəzifə'),field('department_id','Şöbə','select',departmentOptions,false),
      prefill(field('access_role','Səlahiyyət','select',roles),'worker'),
    ],async v=>{ await provision({...v,branch_id:branch,company_id:company}); await refresh('Aktiv əməkdaş yaradıldı'); }));
    staff.prepend(newAccount);
    if (profileAvailable) {
      const member = selected.id;
      staffProfile.append(form('Əməkdaşı redaktə et',[
        prefill(field('display_name','Ad və soyad'),selected.full_name),
        jobTitleField('position_name','Vəzifə',selected.job_title,false),
        prefill(field('department','Şöbə','select',departmentOptions,false),selected.department_id),
        prefill(field('new_role','Səlahiyyət','select',roles),selected.access_role),
      ],async v=>{ await rpc('edit_member',{...v,member,department:v.department||null}); await refresh(); }));
      staffProfile.append(form('Giriş e-poçtunu dəyiş',[field('email','Yeni e-poçt','email')],
        async v=>{ await provision({...v,operation:'change_email',member}); await refresh('E-poçt Supabase Auth-da dəyişdirildi'); }));
      const temporary=field('password','Müvəqqəti şifrə · ən az 12 simvol','password');
      const temporaryInput=temporary.querySelector('input');
      temporaryInput.autocomplete='new-password';
      temporaryInput.minLength=12;
      temporaryInput.readOnly=true;
      temporaryInput.addEventListener('focus',()=>{
        temporaryInput.value='';
        temporaryInput.readOnly=false;
      },{once:true});
      staffProfile.append(form('Müvəqqəti şifrə təyin et',[temporary],async v=>{
        if (v.password.length<12) throw new Error('Müvəqqəti şifrə ən az 12 simvol olmalıdır.');
        await provision({...v,operation:'reset_password',member});
        await refresh('Müvəqqəti şifrə təyin edildi');
      }));
      const profileActions=element('div',null,'staff-profile-actions');
      if (selected.access_role==='worker') {
        if (selected.active) profileActions.append(button('Üz kodu yarat',()=>showFaceEnrollmentCode(selected),'secondary'));
        profileActions.append(button('Üzü ləğv et',async()=>{
          if (!await askConfirmation(selected.full_name+' üçün saxlanmış üz nümunəsi silinsin?')) return;
          await rpc('revoke_kiosk_face',{employee:member});
          notice.textContent='Üz qeydiyyatı ləğv edildi.';
        },'secondary'));
      }
      profileActions.append(button(selected.active?'Deaktiv et':'Aktiv et',async()=>{
        await rpc('set_member_active',{member,enabled:!selected.active}); await refresh();
      },'secondary'),button('Siyahıdan sil',async()=>{
        if (!await askConfirmation(selected.full_name+' siyahıdan silinsin? Əməliyyat tarixçəsi saxlanacaq.')) return;
        await rpc('archive_member',{member}); state.staffMember=''; await refresh('Əməkdaş silindi');
      },'danger'));
      staffProfile.append(profileActions);
    }
  }
  if (data.reasons.length) {
    const reasonList=panel('Mövcud səbəblər');
    for (const [category,caption] of translated(categories)) {
      const entries=data.reasons.filter(r=>r.category===category);
      if (!entries.length) continue;
      const group=disclosure(caption+' · '+entries.length);
      for (const reason of entries) {
        const row=personRow(reason.label,'',statusBadge(reason.active),false);
        group.append(row);
        if (!canManage) continue;
        const edit=form('',[prefill(field('label','Səbəbin mətni'),reason.label)],
          async v=>{await result(client.from('reasons').update({label:v.label}).eq('id',reason.id));await refresh();},'Saxla');
        edit.append(button(reason.active?'Deaktiv et':'Aktiv et',async()=>{
          await result(client.from('reasons').update({active:!reason.active}).eq('id',reason.id));await refresh();
        },reason.active?'danger':'secondary'));
        group.append(edit);
      }
      reasonList.append(group);
    }
    section('Hazır səbəblər',reasonList);
  }
  section('Əməkdaşlar',columns(staff,staffProfile));
  section('Hazır səbəblər',
    form('Yeni səbəb',[field('category','Kateqoriya','select',translated(categories)),field('label','Seçim mətni')],
      async v=>{ await add('reasons',{...v,branch_id:branch}); await refresh(); }));
  const employees = options(members.filter(m=>m.branch_id===branch&&m.active&&!m.archived_at),labelMember);
  const shiftForm=(published)=>form('',[
    field('member','Əməkdaş','select',employees),field('start','Başlanğıc','datetime-local'),
    field('end','Son','datetime-local'),field('break_start','Fasilənin başlanğıcı','datetime-local',[],false),
    field('break_end','Fasilənin sonu','datetime-local',[],false),
    field('leave','İcazə','select',[['false','İş növbəsi'],['true','Təsdiqli icazə']]),
    ...(!published?[field('repeat','Təkrar','select',[['once','Bir dəfə'],['daily','Hər gün'],['weekly','Hər həftə']]),
    prefill(field('count','Növbə sayı','number'),'1')]:[]),
  ],async v=>{
    const entry={member:v.member,start:azInput(v.start),end:azInput(v.end),
      break_start:azInput(v.break_start),break_end:azInput(v.break_end),leave:v.leave==='true'};
    if (!(entry.end>entry.start) || Boolean(entry.break_start)!==Boolean(entry.break_end) ||
        (entry.break_start && !(entry.break_start>=entry.start && entry.break_end<=entry.end && entry.break_end>entry.break_start))) {
      throw new Error('Növbə və fasilə vaxtlarını yoxlayın.');
    }
    if (published) {
      await rpc('edit_published_shift',{shift:published.id,starts:entry.start,ends:entry.end,
        break_starts:entry.break_start,break_ends:entry.break_end,leave_shift:entry.leave,
        previous_start:published.planned_start,previous_end:published.planned_end,
        previous_break_start:published.planned_break_start,previous_break_end:published.planned_break_end,previous_leave:published.on_leave});
      return refresh('Növbə yeniləndi');
    }
    const count=v.repeat==='once'?1:Number(v.count);
    if (!Number.isInteger(count)||count<1||count>28) {
      throw new Error('1–28 təkrar seçin.');
    }
    const cadence=(v.repeat==='weekly'?7:1)*86400000;
    const batch=Array.from({length:count},(_,i)=>{
      const offset=time=>time?new Date(new Date(time).getTime()+i*cadence).toISOString():null;
      return {...entry,start:offset(entry.start),end:offset(entry.end),
        break_start:offset(entry.break_start),break_end:offset(entry.break_end)};
    });
    const combined=batch.sort((a,b)=>a.start.localeCompare(b.start));
    let previous;
    for (const row of combined.filter(s=>s.member===entry.member&&!s.leave)) {
      if (previous&&previous.end>row.start) throw new Error('Əməkdaşın növbələri üst-üstə düşür.');
      previous=row;
    }
    const payload={branch,entries:batch,template:null,start_at:null};
    const fingerprint=JSON.stringify(payload);
    if (state.publishFingerprint!==fingerprint || !state.publishId) state.publishId=crypto.randomUUID();
    state.publishFingerprint=fingerprint;
    await rpc('publish_store_plan',{...payload,plan:state.publishId});
    state.publishId=null;
    await refresh('Növbə dərc edildi');
  },published?'Dəyişikliyi saxla':'Növbəni dərc et');
  week=weeklyPlan(data,(member,day,published)=>{
    const editor=shiftForm(published);
    editor.classList.add('shift-form');
    if (member) editor.elements.member.value=member;
    const localTime=value=>value?new Date(Date.parse(value)+4*3600000).toISOString().slice(0,16):'';
    editor.elements.start.value=published?localTime(published.planned_start):day+'T08:00';
    editor.elements.end.value=published?localTime(published.planned_end):day+'T17:00';
    if (published) {
      editor.elements.member.disabled=true;
      editor.elements.break_start.value=localTime(published.planned_break_start);
      editor.elements.break_end.value=localTime(published.planned_break_end);
      editor.elements.leave.value=String(published.on_leave);
    }
    openDialog(published?'Növbəni redaktə et · Bakı vaxtı':'Növbəni planlaşdır · Bakı vaxtı',editor);
  });
  section('Növbələr',week.area);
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
        if (state.draft.length && !await askConfirmation('Cari qaralama hazır ardıcıllıqla əvəz edilsin?')) return;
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
        memberName(byId(members,step.member)),step.minutes,step.after.map(key=>state.draft.find(item=>item.key===key)?.title||key).join(', ')])),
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

const feedbackLabels={yes:'Bəli',neutral:'Orta',no:'Xeyr'};
const feedbackDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});

function refreshFeedbackChart() {
  if (state.page==='reports' && !document.hidden) app.querySelector('.feedback-change-chart')?.dispatchEvent(new Event('feedback-update'));
}
document.addEventListener('visibilitychange',refreshFeedbackChart);
setInterval(()=>{if (!branchLiveConnected) refreshFeedbackChart();},30000);

function drawFeedbackChart(plot,rows) {
  const daily=new Map();
  for (const row of rows) {
    const parts=feedbackDay.formatToParts(new Date(row.created_at));
    const key=['year','month','day'].map(part=>parts.find(item=>item.type===part).value).join('-');
    if (!daily.has(key)) daily.set(key,{yes:0,neutral:0,no:0});
    daily.get(key)[row.response]++;
  }
  plot.replaceChildren();
  if (!daily.size) {
    plot.append(element('p','Seçilmiş tarixlərdə müştəri rəyi yoxdur.'));
    return;
  }
  const days=[...daily].sort(([a],[b])=>a.localeCompare(b)).slice(-14);
  const total=values=>values.yes+values.neutral+values.no;
  const max=Math.max(...days.map(([,values])=>total(values)));
  const legend=element('div',null,'feedback-chart-legend');
  for (const [key,label] of Object.entries(feedbackLabels)) {
    legend.append(element('span',label,'feedback-series-'+key));
  }
  const chart=element('div',null,'feedback-chart-grid');
  chart.style.setProperty('--chart-days',days.length);
  const selected=element('p',null,'feedback-chart-selection');
  for (const [day,values] of days) {
    const summary=day+' · '+Object.entries(feedbackLabels).map(([key,label])=>label+' '+values[key]).join(' · ');
    const column=element('button',null,'feedback-chart-column');
    column.type='button';
    column.setAttribute('aria-label',summary);
    column.title=summary;
    column.onclick=()=>{selected.textContent=summary;};
    const track=element('span',null,'feedback-chart-track');
    track.setAttribute('aria-hidden','true');
    for (const key of Object.keys(feedbackLabels)) {
      const segment=element('span',null,'feedback-series-'+key);
      segment.style.height=100*values[key]/max+'%';
      track.append(segment);
    }
    column.append(track,element('span',day.slice(5).split('-').reverse().join('.'),'feedback-chart-date'));
    chart.append(column);
  }
  selected.setAttribute('aria-live','polite');
  plot.append(legend,chart,selected);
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
  const readFeedback=()=>read('feedback',q=>filtered('created_at',q));
  const [allShifts,allTasks,initialFeedback] = await Promise.all([
    read('shifts',q=>filtered('planned_start',q)),read('tasks',q=>filtered('available_at',q)),
    readFeedback(),
  ]);
  const shifts=scoped?allShifts.filter(s=>memberIds.includes(s.member_id)):allShifts;
  const tasks=scoped?allTasks.filter(t=>memberIds.includes(t.member_id)):allTasks;
  const late=shifts.filter(s=>s.arrived_at&&s.arrived_at>s.planned_start);
  const done=tasks.filter(t=>t.state==='done');
  const active=shifts.filter(s=>s.arrived_at&&!s.departed_at);
  const leave=shifts.filter(s=>s.on_leave);
  let feedback=initialFeedback;
  const detail = panel('Göstəricinin detalları',element('p','Baxmaq üçün göstəricini seçin.'));
  const quota = element('div',null,'metrics');
  const showShifts = rows => table(['Əməkdaş','Növbənin başlanğıcı','Faktiki giriş','Faktiki çıxış','Gecikmə səbəbi'],
    rows.map(s=>[memberName(byId(members,s.member_id)),date(s.planned_start),date(s.arrived_at),date(s.departed_at),byId(data.reasons,s.delay_reason)?.label]));
  const openTask = t => button(t.title,async()=>{
    const [events,reviews,proofs,handoffs]=await Promise.all([
      read('task_events',q=>q.eq('task_id',t.id).order('created_at')),
      read('reviews',q=>q.eq('task_id',t.id).order('created_at')),
      read('proofs',q=>q.eq('task_id',t.id)),
      read('store_handoffs',q=>q.eq('task_id',t.id).order('sent_at')),
    ]);
    detail.replaceChildren(element('h2',t.title),element('p',t.criterion),
      table(['Hadisə','Vaxt','Nəticə'],events.map(e=>[eventName(e.action),date(e.created_at),({
        completed:'Tam icra',partial:'Qismən təhvil',accepted:'Qəbul edildi',accepted_with_issue:'Uyğunsuzluqla qəbul',
      })[e.details?.outcome]||byId(data.reasons,e.details?.reason)?.label||'—'])),
      ...handoffs.map(h=>panel((handoffKinds[h.kind]||'İş')+' təhvili',
        element('p','Verən '+(byId(members,h.sender_id)?.full_name||'—')+' · '+date(h.sent_at)),
        element('p','Alan '+(byId(members,h.recipient_id)?.full_name||'—')+' · '+date(h.received_at)),
        element('p',h.sender_checks.pending_items?'Açıq məsələ qeyd olunub':'Açıq məsələ yoxdur'),
        element('p',h.receiver_result==='accepted_with_issue'?'Uyğunsuzluqla qəbul edilib':
          h.receiver_result==='accepted'?'Qəbul edilib':'Qəbul gözlənilir'))),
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
    [openTask(t),memberName(byId(members,t.member_id)),title[t.state],date(t.completed_at)]));
  const percent = (count,total) => total ? count+'/'+total+' · '+Math.round(100*count/total)+'%' : '0 / 0';
  const metric=(name,value,view)=>{
    const control=button('',async()=>{
      detail.replaceChildren(element('h2',name),view());
      for (const item of quota.children) item.setAttribute('aria-pressed',String(item===control));
    },'metric-card secondary');
    control.setAttribute('aria-pressed','false');
    control.append(element('span',name),element('strong',value));
    quota.append(control);
    return control;
  };
  metric('Gecikmə',percent(late.length,shifts.filter(s=>!s.on_leave&&s.planned_start<=new Date().toISOString()).length),()=>showShifts(late));
  metric('Tamamlanma',percent(done.length,tasks.length),()=>showTasks(tasks));
  metric('Aktiv növbə',active.length,()=>showShifts(active));
  metric('İcazə',leave.length,()=>showShifts(leave));
  const feedbackView=()=>table(['Rəy','Vaxt'],
    feedback.map(row=>[feedbackLabels[row.response],date(row.created_at)]));
  const satisfaction=()=>percent(feedback.filter(row=>row.response==='yes').length,feedback.length);
  const satisfactionMetric=metric('Filial üzrə müştəri məmnuniyyəti',satisfaction(),feedbackView);
  satisfactionMetric.classList.add('report-satisfaction');
  const bonus=button('Bonus',async()=>{
    const rules=await read('bonus_rules',q=>q.eq('branch_id',branch).order('created_at',{ascending:false}));
    const company=byId(data.branches,branch)?.company_id;
    const canDecide=members.some(m=>data.own.includes(m.id)&&(
      m.branch_id===branch&&m.access_role==='branch_admin'||m.company_id===company&&m.access_role==='owner'));
    detail.replaceChildren(element('h2','Bonus namizədliyi'));
    if(canDecide) detail.append(form('Yeni bonus qaydası',[
      field('min_tasks','Minimum tamamlanmış iş','number'),field('min_on_time','Minimum vaxtında icra faizi','number'),
    ],async v=>{
      await rpc('create_bonus_rule',{branch,min_tasks:Number(v.min_tasks),min_on_time:Number(v.min_on_time)});
      await refresh('Bonus qaydası saxlandı');
    }));
    if (!rules.length) {detail.append(element('p','Bonus qaydası yaradılmayıb.'));return;}
    detail.append(form('Dövr üzrə nəticə',[
      field('rule','Qayda','select',options(rules,r=>r.min_tasks+' iş · '+r.min_on_time+'% · '+date(r.created_at))),
      field('start_day','Başlanğıc','date'),field('end_day','Son','date'),
    ],async v=>{
      if(v.start_day>v.end_day) throw new Error('Tarix sırasını yoxlayın.');
      const rows=await rpc('store_bonus_candidates',v);
      const body=rows.filter(r=>r.completed>0||r.decision!=null).map(r=>{
        let status=r.decision==null?(r.eligible?'Namizəd':'Meyar ödənməyib'):
          r.decision?'Təsdiqlənib':'Rədd edilib';
        if(canDecide&&r.eligible&&r.decision==null&&!data.own.includes(r.member_id)){
          const actions=element('div');
          const decide=async approve=>{
            await rpc('decide_bonus',{...v,employee:r.member_id,approve});await refresh('Bonus qərarı saxlandı');
          };
          actions.append(button('Təsdiqlə',()=>decide(true)),button('Rədd et',()=>decide(false),'secondary'));
          status=actions;
        }
        return [memberName(byId(members,r.member_id)),r.completed,r.on_time,status];
      });
      detail.querySelector('.bonus-results')?.remove();
      const result=table(['Əməkdaş','Tamamlanıb','Vaxtında','Qərar'],body);
      result.classList.add('bonus-results');
      detail.append(result);
    },'Namizədləri göstər'));
  });
  const complaints=button('Şikayətlər',async()=>{
    const cases=await read('feedback_cases',q=>q.eq('branch_id',branch).order('created_at',{ascending:false}));
    const labels={open:'Açıq',assigned:'Təyin edilib',resolved:'Həll edilib'};
    const people=options(members.filter(m=>m.branch_id===branch&&m.active&&!m.archived_at),labelMember);
    const entries=cases.map(item=>{
      const reason=byId(data.reasons,byId(feedback,item.feedback_id)?.reason_id);
      const card=panel(reason?.label||'Müştəri rəyi',
        element('p',labels[item.status]+' · '+date(item.created_at)),
        memberName(byId(members,item.assigned_member)));
      const update=async params=>{
        await rpc('update_feedback_case',{feedback:item.feedback_id,...params});
        await refresh();
      };
      if(item.status!=='resolved') card.append(form('',[
        field('assignee','Məsul əməkdaş','select',people),
      ],v=>update(v),'Təyin et'),button('Həll edildi',()=>update({resolved:true}),'secondary'));
      return card;
    });
    detail.replaceChildren(element('h2','Müştəri şikayətləri'),
      ...(entries.length?entries:[element('p','Şikayət qeydi yoxdur')]));
  },'secondary');
  const ticket = button('Rəy keçidi',async()=>{
    const id=await rpc('issue_feedback_station',{branch});
    const a=element('a','Rəy ekranını aç'); a.href='./?feedback='+encodeURIComponent(id);
    a.target='_blank'; a.rel='noopener noreferrer';
    detail.replaceChildren(element('h2','Müştəri rəyi'),a);
  },'secondary');
  const comparison=members.some(m=>data.own.includes(m.id)&&m.access_role==='owner')?
    button('Müqayisə',async()=>{
      const rows=await rpc('store_branch_comparison',{
        period_start:range.from?azInput(range.from+'T00:00'):null,
        period_end:range.to?new Date(new Date(azInput(range.to+'T00:00')).getTime()+86400000).toISOString():null,
      });
      const links=rows.map(row=>[row.company_name,button(row.branch_name,async()=>{
        state.branch=row.branch_id;state.range={from:range.from,to:range.to};await render();
      },'link'),row.planned,row.arrived,row.late,
      percent(Number(row.completed),Number(row.due_tasks)),row.on_time]);
      detail.replaceChildren(element('h2','Filialların müqayisəsi'),table([
        'Şirkət','Filial','Planlı növbə','Gəlib','Gecikib','Tamamlanma','Vaxtında tamamlanıb',
      ],links));
    },'secondary'):null;
  const filter=(name,label,kind,choices=[])=>{
    const control=field(name,label,kind,choices,false);
    control.querySelector('input,select').value=range[name]||'';
    return control;
  };
  const filters=panel('',form('',[filter('from','Başlanğıc tarix','date'),filter('to','Son tarix','date'),
    filter('department','Şöbə','select',options(data.departments)),
    filter('member','Əməkdaş','select',options(members.filter(m=>m.branch_id===branch),labelMember)),
  ],async v=>{
    if(v.from&&v.to&&v.from>v.to) throw new Error('Tarix sırası yanlışdır.');
    if(v.department&&v.member&&byId(members,v.member)?.department_id!==v.department) throw new Error('Əməkdaş seçilən şöbəyə aid deyil.');
    state.range=v; await render();
  },'Tarixləri tətbiq et'));
  const controls=actions(bonus,ticket,complaints,...(comparison?[comparison]:[]));
  controls.classList.add('report-actions');
  const reportActions=panel('Hesabat əməliyyatları',controls);
  const chart=panel('Müştəri rəylərinin dəyişimi');
  chart.classList.add('feedback-change-chart');
  const plot=element('div',null,'feedback-chart-plot');
  chart.append(plot);
  drawFeedbackChart(plot,feedback);
  let refreshTimer;
  let revision=0;
  chart.addEventListener('feedback-update',()=>{
    clearTimeout(refreshTimer);
    const request=++revision;
    refreshTimer=setTimeout(async()=>{
      try {
        if (!chart.isConnected) return;
        const rows=await readFeedback();
        if (!chart.isConnected || request!==revision) return;
        feedback=rows;
        satisfactionMetric.querySelector('strong').textContent=satisfaction();
        drawFeedbackChart(plot,feedback);
      } catch (error) { console.warn('Feedback chart refresh',error.message); }
    },450);
  });
  const sidebar=element('div',null,'reports-sidebar');
  sidebar.append(chart,reportActions);
  quota.classList.add('report-metrics');
  detail.replaceChildren(element('h2','Tamamlanma'),showTasks(tasks));
  quota.children[1]?.setAttribute('aria-pressed','true');
  return [quota,filters,columns(detail,sidebar)];

}

async function workerHistory(data) {
  if (!data.own.length) return [panel('Əməkdaş hesabı tapılmadı')];
  const tasks=await read('tasks',q=>q.eq('branch_id',data.branch).order('available_at',{ascending:false}).limit(150));
  if (!tasks.length) return [panel(state.page==='results'?'Nəticə yoxdur':'Yeni bildiriş yoxdur')];
  const ids=tasks.map(t=>t.id);
  if (state.page==='results') {
    const reviews=await read('reviews',q=>q.in('task_id',ids).order('created_at',{ascending:false}).limit(100));
    const results=tasks.filter(t=>data.own.includes(t.member_id)&&(t.state==='done'||reviews.some(r=>r.task_id===t.id)));
    return results.length?results.map(t=>{
      const review=reviews.find(r=>r.task_id===t.id);
      const label=review?(review.accepted?'Təsdiqlənib':'Düzəlişə qaytarılıb'):title[t.state];
      const box=panel(t.title,element('span',label,'state-tag'+(review&&!review.accepted?' status-warning':'')));
      if (review) {
        box.append(element('p',date(review.created_at)+' · '+(review.rating?'★'.repeat(review.rating):'Qiymət yoxdur')));
        if (review.reason_id) box.append(element('p',byId(data.reasons,review.reason_id)?.label));
        box.append(button('Etirazlar',()=>go('appeals'),'secondary'));
      }
      return box;
    }):[panel('Nəticə yoxdur')];
  }
  const events=await read('task_events',q=>q.in('task_id',ids)
    .in('action',['complete','rework','approve','approve_time','reject_time','substitute'])
    .order('created_at',{ascending:false}).limit(40));
  const labels={complete:'İcra qeydə alınıb',rework:'İş düzəlişə qaytarılıb',approve:'İş təsdiqlənib',
    approve_time:'Əlavə vaxt təsdiqlənib',reject_time:'Əlavə vaxt sorğusu rədd edilib',substitute:'İcraçı dəyişib'};
  return events.length?events.map(event=>panel(labels[event.action],
    element('p',byId(tasks,event.task_id)?.title),element('p',date(event.created_at)))):[panel('Yeni bildiriş yoxdur')];
}

async function appeals(data) {
  const { branch, own, members, reasons }=data;
  const [entries,tasks,reviews]=await Promise.all([
    read('review_appeals',q=>q.eq('branch_id',branch).order('created_at',{ascending:false})),
    read('tasks',q=>q.eq('branch_id',branch).order('available_at',{ascending:false}).limit(250)),
    read('reviews',q=>q.order('created_at',{ascending:false}).limit(250)),
  ]);
  const company=byId(data.branches,branch)?.company_id;
  const canDecide=members.some(m=>own.includes(m.id)&&(
    (m.branch_id===branch&&m.access_role==='branch_admin')||(m.company_id===company&&m.access_role==='owner')));
  const past=reviews.filter(r=>own.includes(byId(tasks,r.task_id)?.member_id)&&!entries.some(a=>a.review_id===r.id));
  const available=options(reasons.filter(r=>r.category==='appeal'&&r.active),r=>r.label);
  const content=[];
  if (past.length) {
    if (!available.length) content.push(panel('Etiraz səbəbləri hələ qurulmayıb'));
    else content.push(form('Yoxlamaya etiraz et',[
      field('review','Yoxlama','select',options(past,r=>
        (byId(tasks,r.task_id)?.title||'Tapşırıq')+' · '+date(r.created_at))),
      field('reason','Səbəb','select',available),
    ],async v=>{await rpc('submit_review_appeal',v);await refresh('Etiraz göndərildi');},'Göndər'));
  }
  if (!entries.length) content.push(panel('Etiraz qeydi yoxdur'));
  for (const item of entries) {
    const itemPanel=panel(byId(tasks,item.task_id)?.title||'Yoxlamaya etiraz',
      memberName(byId(members,item.member_id)),element('p',date(item.created_at)),
      element('p',(byId(reasons,item.reason_id)?.label||'—')+' · '+appealStatus[item.status]));
    const review=byId(reviews,item.review_id);
    if (review) itemPanel.append(element('p',(review.accepted?'Yoxlama təsdiqlənib':'Düzəlişə qaytarılıb')+
      (review.rating?' · '+ '★'.repeat(review.rating):'')));
    if (item.decided_at) itemPanel.append(element('p','Qərar vaxtı · '+date(item.decided_at)));
    const history=element('div');
    itemPanel.append(disclosure('Hadisə tarixçəsi',button('Tarixçəni aç',async()=>{
      const events=await read('task_events',q=>q.eq('task_id',item.task_id).order('created_at').limit(100));
      history.replaceChildren(events.length?table(['Hadisə','Vaxt'],events.map(e=>[eventName(e.action),date(e.created_at)])):
        element('p','Hadisə qeydi yoxdur.'));
    },'secondary'),history));
    if (canDecide && item.status==='pending' && !own.includes(item.member_id) &&
        review?.reviewer_user_id!==state.session.user.id) {
      const decide=async accepted=>{
        await rpc('decide_review_appeal',{appeal:item.id,accepted});await refresh('Qərar saxlandı');
      };
      itemPanel.append(button('Etirazı qəbul et',()=>decide(true)),
        button('Rədd et',()=>decide(false),'secondary'));
    }
    content.push(itemPanel);
  }
  return content;
}

const setupPages={branches:'Filiallar',staff:'Əməkdaşlar',schedule:'Növbələr',templates:'İş şablonları',devices:'Ortaq planşetlər'};
async function render() {
  const generation=state.generation+1;
  try { await renderPage(); }
  finally { if (generation===state.generation) app.setAttribute('aria-busy','false'); }
}
async function renderPage() {
  const generation=++state.generation;
  if (!state.session) { login(); return; }
  app.setAttribute('aria-busy','true');
  const [mustChange,platform]=await reference('access',()=>Promise.all([
    rpc('password_change_required'),rpc('is_platform_admin'),
  ]));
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
  const [companies,branches,members,platformSubscriptions,contracts]=await Promise.all([
    reference('companies',()=>read('companies',q=>q.order('name'))),
    reference('branches',()=>read('branches',q=>q.order('name'))),
    platform?[]:reference('members',()=>read('members',q=>q.order('full_name'))),
    platform?reference('subscriptions',()=>read('company_subscriptions',q=>q.order('created_at',{ascending:false}))):[],
    platform?reference('contracts',()=>read('service_contracts')):[],
  ]);
  if (generation!==state.generation) return;
  if (kiosk && (platform || members.some(x=>x.user_id===state.session.user.id&&x.access_role!=='worker'))) {
    await logout(); notice.textContent='Rəhbər hesabı üçün şəxsi girişdən istifadə edin.'; return;
  }
  const my=members.filter(m=>m.user_id===state.session.user.id&&m.active);
  const own=my.map(m=>m.id);
  const operationalBranches=branches.filter(b=>b.active!==false&&!b.archived_at);
  const branch=platform?'':byId(operationalBranches,state.branch)?.id||operationalBranches[0]?.id||'';
  state.branch=branch;
  const manager=!kiosk&&my.some(m=>m.access_role!=='worker' &&
    (m.branch_id===branch||m.company_id===byId(branches,branch)?.company_id&&m.access_role==='owner'));
  const setupRoute=!platform&&(state.page==='setup'||Boolean(setupPages[state.page])||!branch);
  const owner=my.some(m=>m.access_role==='owner');
  const [reasons,departments,templates,jobTitles,ownerSubscriptions,devices]=await Promise.all([
    branch&&!platform?reference('reasons:'+branch,()=>read('reasons',q=>q.eq('branch_id',branch).order('label'))):[],
    branch&&!platform&&(setupRoute||state.page==='reports')?
      reference('departments:'+branch,()=>read('departments',q=>q.eq('branch_id',branch).order('name'))):[],
    branch&&manager&&setupRoute?reference('templates:'+branch,
      ()=>read('workflow_templates',q=>q.eq('branch_id',branch).order('name'))):[],
    !platform&&!kiosk&&setupRoute?reference('jobs',()=>read('company_job_titles',q=>q.order('name'))):[],
    owner&&setupRoute?reference('subscriptions',()=>read('company_subscriptions',q=>q.order('created_at',{ascending:false}))):[],
    !platform&&branch&&state.page==='devices'?reference('devices:'+branch,
      ()=>read('kiosk_devices',q=>q.eq('branch_id',branch).order('name'))):[],
  ]);
  const subscriptions=platform?platformSubscriptions:ownerSubscriptions;
  if (generation!==state.generation) return;
  nav.replaceChildren();
  const manage=platform||manager||my.some(m=>m.access_role==='owner');
  const canStructure=my.some(m=>m.branch_id===branch&&m.access_role==='branch_admin')||
    my.some(m=>m.access_role==='owner'&&m.company_id===byId(branches,branch)?.company_id);
  const inSetup = manage&&(state.page==='setup'||Boolean(setupPages[state.page])||!branch);
  document.body.dataset.mode=manage?'staff':'worker';
  const navItem=(label,page)=>{
    const control=button(label,()=>go(page),'secondary');
    if ((platform?'platform':!branch?'setup':state.page)===page) control.setAttribute('aria-current','page');
    nav.append(control);
  };
  if (platform) navItem('Platforma və abunə','platform');
  else if (manager) {
    navItem('İcmal','today');
    if (my.some(m=>m.access_role==='owner')) navItem('Filiallar','branches');
    navItem('Heyət','staff');
    navItem('Növbələr','schedule');
    navItem('İş zəncirləri','chain');
    navItem('Təhvillər','handoffs');
    navItem('Keyfiyyət','quality');
    navItem('Hesabatlar','reports');
    if (canStructure) navItem('Ortaq planşetlər','devices');
    navItem('Quruluş','setup');
  } else if (branch) {
    navItem('İşlərim','today');
    navItem('Növbəm','shifts');
    if (!kiosk) {
      navItem('Bildirişlər','notifications');
      navItem('Nəticələrim','results');
      navItem('Etirazlar','appeals');
    }
  } else if (manage) navItem('Quruluş','setup');
  showAccount(my[0],platform);
  const pageTitles={quality:'Keyfiyyət və etirazlar',chain:'İş zəncirləri',handoffs:'Təhvil və keyfiyyət',appeals:'Etirazlar',reports:'Hesabatlar',shifts:'Növbəm',notifications:'Bildirişlər',results:'Nəticələrim'};
  const heading = platform?'Platforma və abunə':inSetup?(setupPages[state.page]||'Quruluş'):pageTitles[state.page]||
    (manager?(title[my.find(m=>m.branch_id===branch&&m.access_role!=='worker')?.access_role||'owner']+' · Bu gün'):
      my[0]?'İşlərim':'VitrinOps idarəetməsi');
  const pageHead=element('div',null,'workspace-heading');
  const pageIntro=element('div');
  pageIntro.append(element('h1',heading));
  pageHead.append(pageIntro);
  const content=[pageHead];
  if (kiosk) content.push(kioskCountdown);
  if (my[0]) {
    if (!manager) pageIntro.append(element('p','Növbə, tapşırıqlar və bildirişlər'));
  }
  if (!platform && operationalBranches.length>1) {
    const branchPicker=field('branch','Filial','select',options(operationalBranches));
    const select=branchPicker.querySelector('select');
    select.value=branch;
    select.onchange=async()=>{
      state.branch=select.value; state.scheduleWeek=0; state.staffMember=''; state.draft=[]; state.draftName=''; state.draftTemplate=''; state.publishId=null; state.preset=''; state.range={};
      try { await render(); } catch(error) { notice.textContent=error.message; }
    };
    pageHead.append(branchPicker);
  }
  showBranchBrand(platform?null:byId(branches,branch));
  const data={platform,companies,branches,members,jobTitles,subscriptions,devices,own,branch,manager,reasons,departments,templates};
  if (platform) {
    data.contracts=contracts;
    content.push(platformView(data));
  }
  else if (inSetup) content.push(...setup(data));
  else if (manager&&state.page==='reports') content.push(...await reports(data));
  else if (branch&&state.page==='appeals') content.push(...await appeals(data));
  else if (branch && ['results','notifications'].includes(state.page)) content.push(...await workerHistory(data));
  else if (branch) content.push(...await today(data));
  else content.push(panel('Hesab filiala bağlanmayıb',element('p','Şirkət administratoruna müraciət edin.')));
  if (generation!==state.generation) return;
  show(...content);
  if (!platform && branch && ['today','shifts','notifications','results','chain','handoffs','quality','reports'].includes(state.page)) listenToBranch(branch);
  else stopLive();
  tick();
}

async function boot() {
  const ticket=args.get('feedback');
  if (ticket) {
    document.body.dataset.mode='feedback';
    const [data]=await rpc('feedback_form',{ticket});
    if (!data) { show(panel('Rəy keçidinin vaxtı bitib')); return; }
    let submitting=false;
    const goFeedback=async(answer,reason=null)=>{
      if (submitting) return;
      submitting=true;
      try {
        await rpc('submit_feedback',{ticket,answer,reason});
        screen.replaceChildren(panel('Rəyiniz üçün təşəkkür edirik',element('p','5 saniyə sonra yenidən rəy vermək olar.')));
        setTimeout(async()=>{
          try {
            const [next]=await rpc('feedback_form',{ticket});
            if (next) {submitting=false;openQuestion();}
            else screen.replaceChildren(panel('Yeni rəy keçidi tələb olunur'));
          } catch(error) {screen.replaceChildren(panel('Rəy ekranı açılmadı',element('p',error.message),button('Yenidən yoxla',boot)));}
        },5000);
      } catch(error) {submitting=false;throw error;}
    };
    const screen=element('div',null,'feedback-screen');
    const buttons=element('div',null,'feedback-options');
    buttons.append(button('Bəli',()=>goFeedback('yes')),button('Orta',()=>goFeedback('neutral'),'warning'),
      button('Xeyr',async()=>{
        screen.replaceChildren(panel('Rəyin səbəbi',form('',[
          field('reason','Səbəb','select',options(data.reasons,r=>r.label),false),
        ],v=>goFeedback('no',v.reason||null),'Göndər'),
        button('Geri',async()=>openQuestion(),'secondary')));
      },'danger'));
    const openQuestion=()=>screen.replaceChildren(element('h1','Müştəri rəyi'),
      panel(data.branch_name,element('h2','Xidmətimizdən razı qaldınız?'),buttons));
    openQuestion();
    show(screen);
    return;
  }
  state.session=(await result(client.auth.getSession())).session;
  await render();
}
boot().catch(error=>show(panel('Tətbiqi açmaq mümkün olmadı',element('p',error.message),
  button('Yenidən yoxla',boot))));
