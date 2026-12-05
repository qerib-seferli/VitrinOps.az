import { createClient, jsQR, QRCode } from './vendor.js';

const API = 'https://nidckovpvqluzemkbuxn.supabase.co';
const KEY = 'sb_publishable_UhQC5S2aI4z4QQchoyqfzw_x2XmNGV4';
const root = document.querySelector('#app');
const modal = document.querySelector('#modal');
const toast = document.querySelector('#toast');
const params = new URLSearchParams(location.search);
const entry = params.get('mağaza') ?? params.get('store');
const kiosk = params.get('feedback');
const db = createClient(API, KEY,{auth:{storageKey:'vitrinops-session:'+(entry||'platform')}});
const state = {
  user: null, admin: false, role: null, store: null, stores: [], companies: [],
  jobs: [], zones: [], people: [], presence: [], shifts: [], notifications: [], page: 'overview', filter: 'all',
};
const labels = {assigned:'Gözləyir',active:'İcradadır',review:'Yoxlamadadır',complete:'Tamamlanıb',late:'Gecikir'};
const roles = { admin:'Platforma administratoru',owner:'Şirkət sahibi',manager:'Mağaza müdiri',lead:'Şöbə məsulu',worker:'İşçi' };
const audit = {assigned:'Təyin edildi',start:'Başladı',finish:'Yoxlamaya göndərildi',approve:'Təsdiqləndi',return:'Düzəlişə qaytarıldı',handover:'Təhvil verildi',accept:'Təhvil qəbul edildi',extension:'Əlavə vaxt istədi',extend:'Əlavə vaxt təsdiqləndi',deny:'Əlavə vaxt rədd edildi',plan:'Planlaşdırıldı',in:'Növbəyə giriş',pause:'Fasilə başladı',resume:'Fasilədən qayıtdı',out:'Növbədən çıxış'};
const quality = [{id:4,name:'Əla'},{id:3,name:'Yaxşı'},{id:2,name:'Orta'},{id:1,name:'Zəif'}];
const plans = {trial:'Sınaq',active:'Aktiv',paused:'Dayandırılıb'};
const kinds = ['Şöbə','Vitrin','Rəf','Kassa','Giriş','Divar','Soyuducu','Digər'];
const departments = ['Meyvə-tərəvəz','Ət','Qastronom','Un məmulatları','İçkilər','Kassa','Təmizlik'];
let realtime, refreshTimer, toastTimer, scanStream, scanFrame, gpsWatch, gpsTimer, gpsSent = 0, sound, revision = 0, notificationStore;
const own = () => state.people.find(person => person.uid === state.user?.id);
const manage = () => ['admin','owner','manager'].includes(state.role);
const openShift = () => state.shifts.find(shift => shift.uid === state.user?.id && shift.started && !shift.ended);
const el = (selector, node = document) => node.querySelector(selector);
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options = (rows, id, name, selected) => rows.map(row => `<option value="${html(row[id])}" ${String(row[id]) === String(selected) ? 'selected' : ''}>${html(row[name])}</option>`).join('');
const stamp = value => value ? new Intl.DateTimeFormat('az-AZ',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)) : '—';
const localDate = value => {
  const date = new Date(value);
  return new Date(date - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const seconds = total => [Math.floor(total/3600),Math.floor(total/60)%60,total%60].map(n=>String(n).padStart(2,'0')).join(':');
const shopMedia = path => path ? db.storage.from('vo-brand').getPublicUrl(path).data.publicUrl : '';
const badge = value => `<span class="pill" data-status="${value}">${labels[value]}</span>`;
const statusOf = job => job.status !== 'complete' && Date.parse(job.due)<Date.now() ? 'late' : job.status;
const findZone = id => state.zones.find(zone => zone.id === id);
const person = uid => state.people.find(member => member.uid === uid);
const personName = uid => person(uid)?.name ?? '—';
const input = (label,name,value='',type='text',more='') => `<label>${label}<input type="${type}" name="${name}" value="${html(value)}" ${more}></label>`;
const note = (name,label='Qeyd',value='') => `<label>${label}<textarea name="${name}" maxlength="2500" required>${html(value)}</textarea></label>`;
const select = (label,name,content,more='') => `<label>${label}<select name="${name}" ${more}>${content}</select></label>`;
const errorOf = response => {
  if (response.error) throw new Error(response.error.message);
  return response.data;
};
const rpc = async (name,args={}) => errorOf(await db.rpc(name,args));
const rows = async query => errorOf(await query) ?? [];
function flash(message) {
  if(modal.open){
    let messageBox=el('.dialog-feedback',modal);
    if(!messageBox){
      messageBox=document.createElement('p');
      messageBox.className='dialog-feedback';
      messageBox.setAttribute('role','status');
      el('#modal-title',modal)?.parentElement.after(messageBox);
    }
    messageBox.textContent=message;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>messageBox.remove(),5500);
    return;
  }
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.textContent='',5500);
}
function fail(error) {
  flash(error?.message || 'Əməliyyat tamamlanmadı');
}
function theme(value = localStorage.getItem('vo-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) {
  document.documentElement.dataset.theme=value;
  localStorage.setItem('vo-theme',value);
}
let installEvent;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const appleMobile=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installKey=()=>`vo-install-dismissed:${state.store?.slug||'platform'}`;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installEvent=event;
  if(state.user) renderInstall();
});
window.addEventListener('appinstalled',()=>{installEvent=null;sessionStorage.setItem(installKey(),'1');renderInstall();});
function renderInstall() {
  const previous=el('.install-card');
  const shop=state.store;
  if(!state.user||!shop||standalone()||sessionStorage.getItem(installKey())) {previous?.remove();return;}
  if(previous?.dataset.store===shop.slug) return;
  previous?.remove();
  const box=document.createElement('aside');box.className='install-card';box.dataset.store=shop.slug;
  const logo=shopMedia(mediaPath(shop.logo))||'./assets/icon-64.png';
  box.innerHTML=`<img src="${html(logo)}" alt=""><span><strong>${html(shop.name)} VitrinOPS</strong><br><small>Tətbiqi əsas ekrana əlavə et</small></span>${action('install','Quraşdır')}${action('dismiss-install','×')}`;
  el('[data-action=dismiss-install]',box).setAttribute('aria-label','Quraşdırma təklifini bağla');
  document.body.append(box);
}
async function installApp() {
  if(installEvent&&!appleMobile()){
    const event=installEvent;installEvent=null;
    await event.prompt();
    await event.userChoice;
    sessionStorage.setItem(installKey(),'1');renderInstall();
    return;
  }
  dialog('Tətbiqi quraşdır',`<p>${appleMobile()?'Safari-də Paylaş → Əsas ekrana əlavə et seç.':'Brauzer menyusunda Tətbiqi quraşdır və ya Əsas ekrana əlavə et seçimini aç.'}</p>`);
}
async function requestNotifications() {
  if(!('Notification' in window)){flash(appleMobile()?'Bildiriş üçün tətbiqi Safari-dən əsas ekrana əlavə edib oradan aç.':'Bu brauzer cihaz bildiriş icazəsini dəstəkləmir.');return;}
  const permission=await Notification.requestPermission();
  flash(permission==='granted'?'Cihaz bildiriş icazəsi açıqdır.':permission==='denied'?'Bildiriş icazəsi bağlıdır. Brauzer ayarlarına bax.':'Bildiriş icazəsi gözləyir.');
}
function askLocation() {
  if(openShift()&&!openShift().paused) return gpsWatch==null?startLocation():flash('Məkan paylaşımı açıqdır');
  if(!navigator.geolocation) throw new Error('Cihazda məkan xidməti mövcud deyil');
  navigator.geolocation.getCurrentPosition(()=>flash('Məkan icazəsi açıqdır. Paylaşım növbə başlayanda işləyəcək.'),
    error=>flash(error.code===1?'Cihazın sayt ayarlarında məkan icazəsini aç.':'Məkan siqnalı alınmadı.'),{timeout:15000});
}
function installBrand(store) {
  const slug=store?.slug || entry;
  if(!slug || !navigator.serviceWorker?.controller) return;
  const url=new URL('./',location.href);
  url.searchParams.set('pwa-manifest',slug);
  el('link[rel=manifest]').href=url.href;
  if(store?.logo) el('link[rel=apple-touch-icon]').href=shopMedia(store.logo);
}
function branding(store) {
  installBrand(store);
  const brand=store?.color || '#2563eb';
  const [red,green,blue]=brand.slice(1).match(/.{2}/g).map(pair=>{
    const value=parseInt(pair,16)/255;
    return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
  });
  document.documentElement.style.setProperty('--brand',brand);
  document.documentElement.style.setProperty('--brand-ink',.2126*red+.7152*green+.0722*blue>.18?'#0b1423':'#ffffff');
  document.documentElement.style.setProperty('--accent',store?.accent || '#f97316');
  document.title=store ? `${store.name} · VitrinOps` : 'VitrinOps';
}
let pageScroll;
function showDialog(element) {
  const scrollY=window.scrollY;
  element.showModal();
  if(pageScroll==null){
    pageScroll=scrollY;
    document.body.style.top=`-${pageScroll}px`;
    document.documentElement.classList.add('dialog-scroll-lock');
  }
  element.addEventListener('close',()=>{
    if(document.querySelector('dialog[open]')) return;
    document.documentElement.classList.remove('dialog-scroll-lock');
    document.body.style.removeProperty('top');
    window.scrollTo(0,pageScroll);
    pageScroll=null;
  },{once:true});
}
function dialog(title,body) {
  stopScan();
  delete modal.dataset.job;
  delete modal.dataset.jobVersion;
  modal.innerHTML=`<div class="stack"><div class="row between"><h2 id="modal-title">${html(title)}</h2><button type="button" data-action="close" aria-label="Bağla">✕</button></div>${body}</div>`;
  if(!modal.open) showDialog(modal);
  dressChoices(modal);
}
let floating;
function overlay(panel,title,anchor,restore=()=>{}) {
  floating?.close();
  const layer=document.createElement('dialog');
  layer.className='vo-overlay';
  layer.setAttribute('aria-label',title);
  const close=document.createElement('button');
  close.type='button';close.className='overlay-close';close.textContent='×';close.setAttribute('aria-label','Bağla');
  close.onclick=()=>layer.close();
  layer.append(close,panel);
  document.body.append(layer); floating=layer;
  layer.addEventListener('close',()=>{
    restore();layer.remove();
    if(floating===layer) floating=null;
    if(anchor?.isConnected) anchor.focus({preventScroll:true});
  },{once:true});
  showDialog(layer);
  close.focus({preventScroll:true});
  return layer;
}
function zoomPhoto(src,anchor) {
  const img=new Image();
  img.alt='Böyüdülmüş foto';img.src=src;img.className='photo-large';
  overlay(img,'Foto',anchor).classList.add('photo-overlay');
}
function floatDetails(widget,summary,panel,title) {
  summary.addEventListener('click',event=>{
    event.preventDefault();
    overlay(panel,title,summary,()=>widget.append(panel));
  });
}
function dressChoices(container) {
  for(const field of container.querySelectorAll('select')) {
    const label=field.parentElement;
    const caption=label.firstChild.textContent.trim();
    const widget=document.createElement('details');
    const summary=document.createElement('summary');
    const list=document.createElement('div');
    widget.className='choice';
    list.className='choice-list';
    const update=()=>{
      summary.textContent=field.selectedOptions[0]?.textContent||'Seç';
      summary.setAttribute('aria-label',`${caption}: ${summary.textContent}`);
      for(const button of list.children) button.setAttribute('aria-pressed',String(button.value===field.value));
    };
    for(const option of field.options) {
      const button=document.createElement('button');
      button.type='button';button.textContent=option.textContent;button.value=option.value;button.disabled=option.disabled;
      button.onclick=()=>{
        field.value=button.value;field.dispatchEvent(new Event('change',{bubbles:true}));
        floating?.close();
      };
      list.append(button);
    }
    widget.append(summary,list);
    floatDetails(widget,summary,list,caption);
    widget.addEventListener('toggle',()=>{
      if(widget.open) for(const other of container.querySelectorAll('.choice[open]')) if(other!==widget) other.open=false;
    });
    widget.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&widget.open){event.preventDefault();event.stopPropagation();floating?.close();}
    });
    field.classList.add('choice-native');field.tabIndex=-1;
    field.addEventListener('change',update);update();
    label.after(widget);
  }
}

function imagePicker(label,name,required=false) {
  return `<label class="image-picker">${html(label)}
    <span class="image-picker-control">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg>
      <span class="image-picker-name" aria-hidden="true">Şəkil seç</span>
      <input type="file" name="${name}" accept="image/*${name==='avatar'?',.heic,.heif,image/heic,image/heif':''}" ${required?'required':''}>
    </span>
  </label>`;
}

function editor(title,body,save,label='Yadda saxla') {
  dialog(title,`<form class="stack" id="edit">${body}<button class="primary">${label}</button></form>`);
  for(const field of modal.querySelectorAll('.image-picker input')) {
    field.addEventListener('change',()=>{
      el('.image-picker-name',field.parentElement).textContent=field.files[0]?.name||'Şəkil seç';
    });
  }
  for(const field of modal.querySelectorAll('[data-local-date]')) {
    const iso=field.value;
    field.value=iso ? iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4)+' '+iso.slice(11):'';
    field.placeholder='gg.aa.iiii ss:dd';
    field.pattern='[0-9]{2}\\.[0-9]{2}\\.[0-9]{4} [0-9]{2}:[0-9]{2}';
    calendar(field);
  }
  bindForm(el('#edit'), async values => {
    const keep = await save(values);
    if (keep !== false) modal.close();
  });
}
const calendarMonths=['Yanvar','Fevral','Mart','Aprel','May','İyun','İyul','Avqust','Sentyabr','Oktyabr','Noyabr','Dekabr'];
function calendar(field) {
  const details=document.createElement('details');
  details.className='calendar';
  const summary=document.createElement('summary');
  summary.setAttribute('aria-label',`${field.parentElement.firstChild.textContent.trim()} · Təqvim`);
  summary.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>';
  const panel=document.createElement('div');
  details.append(summary,panel);
  const row=document.createElement('span');
  row.className='date-field';
  field.replaceWith(row);
  row.append(field,details);
  floatDetails(details,summary,panel,'Tarix və saat');
  let month;
  const draw=()=>{
    const y=month.getFullYear(), m=month.getMonth();
    const days=new Date(y,m+1,0).getDate();
    const blanks=(new Date(y,m,1).getDay()+6)%7;
    panel.innerHTML=`<div class="row between"><button type="button" data-month="-1" aria-label="Əvvəlki ay">‹</button><strong>${calendarMonths[m]} ${y}</strong><button type="button" data-month="1" aria-label="Növbəti ay">›</button></div><div class="calendar-days">${['B.e','Ç.a','Ç','C.a','C','Ş','B'].map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat(blanks)}${Array.from({length:days},(_,i)=>`<button type="button" data-day="${i+1}">${i+1}</button>`).join('')}</div><label>Saat (24 saat)<input class="calendar-time" type="text" value="${html(el('.calendar-time',panel)?.value||field.value.slice(-5)||localDate(Date.now()).slice(-5))}" placeholder="08:30"></label>`;
  };
  summary.addEventListener('click',()=>{
    {
      const [d,m,y]=field.value.split(/[. ]/);
      month=y?new Date(Number(y),Number(m)-1,1):new Date();draw();
    }
  });
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button) return;
    if(button.dataset.month){month.setMonth(month.getMonth()+Number(button.dataset.month));draw();return;}
    if(button.dataset.day){
      const time=el('.calendar-time',panel).value.trim();
      if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)){flash('Saatı ss:dd formatında yaz');return;}
      field.value=String(button.dataset.day).padStart(2,'0')+'.'+String(month.getMonth()+1).padStart(2,'0')+'.'+month.getFullYear()+' '+time;
      field.dispatchEvent(new Event('change',{bubbles:true}));
      floating?.close();
    }
  });
}

function bindForm(form,handler) {
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=el('button[type=submit],button:not([type])',form);
    if(button?.disabled) return;
    if(button) button.disabled=true;
    try { await handler(new FormData(form)); } catch(error) { fail(error); }
    finally { if(button) button.disabled=false; }
  });
}
const value = (form,key) => String(form.get(key) ?? '').trim();
const nullable = (form,key) => value(form,key) || null;
const number = (form,key) => value(form,key) === '' ? null : Number(form.get(key));
const date=(form,key)=>{
  const raw=value(form,key);
  const parts=/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(raw);
  if(!parts){if(!raw.includes('T')) throw new Error('Tarixi gg.aa.iiii ss:dd formatında yaz');return new Date(raw).toISOString();}
  const [,day,month,year,hour,minute]=parts;
  const iso=`${year}-${month}-${day}T${hour}:${minute}`;
  const parsed=new Date(iso);
  if(!Number.isFinite(+parsed)||localDate(parsed)!==iso) throw new Error('Tarixi gg.aa.iiii ss:dd formatında düzgün yaz');
  return parsed.toISOString();
};
async function edge(body) {
  const session=errorOf(await db.auth.getSession()).session;
  const response=await fetch(`${API}/functions/v1/vitrinops-admin`,{method:'POST',headers:{
    'Content-Type':'application/json',apikey:KEY,Authorization:`Bearer ${session?.access_token ?? ''}`
  },body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok) throw new Error(data.error || 'Server əməliyyatı alınmadı');
  return data;
}
function signin(brand) {
  branding(brand);
  const heading=brand?.name || 'VitrinOps';
  root.innerHTML=`<main class="auth"><section class="card stack">
    <img class="authmark" src="${html(shopMedia(brand?.logo) || './assets/vitrinops.webp')}" alt="${html(heading)}">
    ${brand?.banner ? `<img class="banner" src="${html(shopMedia(brand.banner))}" alt="">` : ''}
    <div class="stack"><h1>${html(heading)}</h1><p class="muted">İş hesabına daxil ol</p></div>
    <form class="stack" id="signin">
      ${brand ? input('Telefon nömrəsi','phone','','tel','autocomplete="username" required placeholder="+994 …"') : input('Administrator e-poçtu','email','','email','autocomplete="username" required')}
      ${input('Şifrə','password','','password','autocomplete="current-password" required')}
      <button class="primary">Daxil ol</button>
    </form>
    ${brand ? '<a href="./">Platforma administratoru</a>' : '<form id="shop-link"><label>Mağaza kodu<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" required placeholder="meyveci"></label><button>Mağazaya keç</button></form>'}
  </section></main>`;
  bindForm(el('#signin'),async form=>{
    const email=brand ? `${brand.id}.${value(form,'phone').replace(/\D/g,'')}@staff.vitrinops.az` : value(form,'email');
    errorOf(await db.auth.signInWithPassword({email,password:String(form.get('password'))}));
    await boot();
  });
  if(el('#shop-link')) bindForm(el('#shop-link'), form=>{ location.search=new URLSearchParams({store:value(form,'slug')}); });
}
function passwordEditor(forced=false) {
  editor(forced ? 'Müvəqqəti şifrəni dəyiş' : 'Şifrəni dəyiş',
    input('Cari şifrə','current','','password','autocomplete="current-password" required') +
    input('Yeni şifrə','password','','password','autocomplete="new-password" minlength="12" maxlength="72" required') +
    input('Yeni şifrə təkrar','confirmation','','password','autocomplete="new-password" minlength="12" maxlength="72" required'),
    async form=>{
      if(form.get('password')!==form.get('confirmation')) throw new Error('Yeni şifrələr uyğun deyil');
      await edge({action:'password',current:form.get('current'),password:form.get('password')});
      await db.auth.signOut({scope:'local'});
      await boot();
      flash('Şifrə dəyişdi. Yeni şifrə ilə daxil ol.');
    });
}
async function kioskPage() {
  const store=entry?(await rpc('vo_brand',{slug_arg:entry}))[0]:null;
  branding(store);
  const reasons={service:'İşçi davranışı',queue:'Növbə',quality:'Məhsul keyfiyyəti',price:'Qiymət və ya çəki',other:'Digər'};
  root.innerHTML=`<main class="auth"><section class="card stack">
    <img class="authmark" src="${html(shopMedia(store?.logo)||'./assets/vitrinops.webp')}" alt="">
    <h1>${html(store?.name||'Müştəri rəyi')}</h1><p>Xidmətimizdən razı qaldınız?</p>
    <form id="kiosk-form" class="stack">
      ${select('Seçim','score','<option value="yes">Bəli</option><option value="neutral">Orta</option><option value="no">Xeyr</option>')}
      <div id="kiosk-reasons" hidden>${select('Səbəb','reason',options(Object.entries(reasons).map(([id,name])=>({id,name})),'id','name'))}</div>
      <button class="primary">Rəyi göndər</button></form><p id="kiosk-result" role="status"></p>
    </section></main>`;
  const form=el('#kiosk-form');
  const reasonsBox=el('#kiosk-reasons');
  form.elements.score.onchange=()=>{reasonsBox.hidden=form.elements.score.value!=='no';};
  bindForm(form,async data=>{
    const v=value(data,'score');
    await rpc('vo_feedback_submit',{k:kiosk,v,r:v==='no'?value(data,'reason'):null});
    form.reset();
    reasonsBox.hidden=true;
    el('#kiosk-result').textContent='Rəyiniz üçün təşəkkür edirik.';
  });
}
async function boot() {
  if(kiosk) return kioskPage();
  const session=errorOf(await db.auth.getSession()).session;
  const brand=entry ? (await rpc('vo_brand',{slug_arg:entry}))[0] : null;
  if(!session) {
    state.user=null;renderInstall();
    if(entry && !brand) flash('Mağaza kodu tapılmadı');
    signin(brand);
    return;
  }
  const {data:{user},error}=await db.auth.getUser();
  if(error || !user) {
    await db.auth.signOut({scope:'local'});
    signin(brand);
    return;
  }
  state.user=user;
  if(user.app_metadata.vo_temporary) {
    branding(brand);
    root.innerHTML='<main class="auth"><section class="card stack"><h1>Şifrəni yenilə</h1><button class="primary" data-action="password">Müvəqqəti şifrəni dəyiş</button><button data-action="logout">Hesabdan çıx</button></section></main>';
    passwordEditor(true);
    return;
  }
  state.admin=await rpc('vo_admin');
  await loadStores(brand?.id);
  state.page=state.admin || !state.store ? 'stores' : 'overview';
  await refresh();
  resumeLocation();
  if(state.role==='worker'){state.page='jobs';render();}
  subscribe();
}
async function loadStores(preferred) {
  [state.stores,state.companies]=await Promise.all([rows(db.from('vo_stores').select('*').order('name')), rows(db.from('vo_companies').select('*').order('name'))]);
  state.store=state.stores.find(s=>s.id===(preferred||state.store?.id)) || state.stores[0] || null;
}
async function storeJobs(store) {
  const open=[];
  for(let from=0;;from+=300) {
    const batch=await rows(db.from('vo_jobs').select('*').eq('store',store).neq('status','complete').order('created',{ascending:false}).order('id').range(from,from+299));
    open.push(...batch);
    if(batch.length<300) break;
  }
  const closed=await rows(db.from('vo_jobs').select('*').eq('store',store).eq('status','complete').order('completed',{ascending:false}).limit(200));
  return open.concat(closed);
}
let pendingPresence, presenceRead;
function updatePresence(record) {
  state.presence=state.presence.filter(p=>p.uid!==record.uid).concat(record);
}
function acceptPresence(record) {
  if(record.store!==state.store?.id) return false;
  const old=state.presence.find(p=>p.uid===record.uid);
  if(old&&['received','latitude','longitude','accuracy','zone','scanned'].every(key=>old[key]===record[key])) return false;
  pendingPresence?.set(record.uid,record);
  updatePresence(record);
  return true;
}
async function pollPlanPresence() {
  if(presenceRead||state.page!=='plan'||document.hidden||!state.store||!state.user) return;
  const store=state.store.id;
  const ids=state.people.filter(p=>p.enabled&&onDuty(p.uid)&&workingJob(p.uid)).map(p=>p.uid);
  if(!ids.length) return;
  const snapshot=new Map(state.presence.map(p=>[p.uid,p]));
  const read=rows(db.from('vo_presence').select('uid,store,latitude,longitude,accuracy,received,zone,scanned').eq('store',store).in('uid',ids));
  presenceRead=read;
  try {
    const records=await read;
    if(state.store?.id!==store||state.page!=='plan'||document.hidden) return;
    for(const record of records){
      if(state.presence.find(p=>p.uid===record.uid)===snapshot.get(record.uid)) acceptPresence(record);
    }
  } catch {
    // Realtime can still deliver updates. Retry the scoped read on the next interval.
  } finally {
    if(presenceRead===read) presenceRead=null;
  }
}
async function refresh() {
  const latestPresence=new Map();
  pendingPresence=latestPresence;
  const current=++revision;
  if(!state.store) { state.role=null; render(); return; }
  const s=state.store.id;
  const [role,zones,people,jobs,shifts,presence,notices]=await Promise.all([
    rpc('vo_role',{s}),rows(db.from('vo_zones').select('*').eq('store',s).order('department').order('name')),
    rows(db.from('vo_members').select('*').eq('store',s).order('name')),
    storeJobs(s),
    rows(db.from('vo_shifts').select('*').eq('store',s).order('started',{ascending:false,nullsFirst:true}).limit(500)),
    rows(db.from('vo_presence').select('*').eq('store',s)),
    rows(db.from('vo_notifications').select('*').eq('store',s).order('created',{ascending:false}).limit(100)),
  ]);
  if(revision!==current || s!==state.store?.id) return;
  const previous=state.notifications[0]?.id;
  Object.assign(state,{role,zones,people,jobs,shifts,presence,notifications:notices});
  for(const record of latestPresence.values()) updatePresence(record);
  pendingPresence=null;
  if(notificationStore===s && notices[0]?.id>(previous??0) && !notices[0].seen) {
    flash(notices[0].message);
    playSound();
    if(document.hidden&&window.Notification?.permission==='granted'){
      navigator.serviceWorker?.getRegistration().then(registration=>registration?.showNotification(`${state.store.name} VitrinOPS`,{body:notices[0].message,icon:shopMedia(mediaPath(state.store.logo))||'./assets/icon-192.png'})).catch(()=>{});
    }
  }
  notificationStore=s;
  if(gpsWatch!=null && (!openShift() || openShift().paused)) stopLocation(false);
  render();
  const detail=modal.open&&state.jobs.find(job=>job.id===modal.dataset.job);
  if(detail&&!floating?.open&&String(detail.version)!==modal.dataset.jobVersion) jobDetail(detail.id,true).catch(fail);
}
function subscribe() {
  if(realtime) db.removeChannel(realtime);
  realtime=db.channel(`vo-${crypto.randomUUID()}`);
  const store=state.store?.id;
  if(store) realtime.on('postgres_changes',{schema:'public',table:'vo_presence',event:'*',filter:'store=eq.'+store},event=>{
    if(state.store?.id!==store||event.new?.store!==store) return;
    if(acceptPresence(event.new)&&state.page==='plan'&&!document.hidden) refreshPlanPins();
  });
  for(const table of ['vo_jobs','vo_zones','vo_members','vo_shifts','vo_notifications','vo_stores','vo_companies']) {
    realtime.on('postgres_changes',{schema:'public',table,event:'*'},()=>{
      clearTimeout(refreshTimer);
      refreshTimer=setTimeout(async()=>{
        try {
          if(['vo_stores','vo_companies'].includes(table)) await loadStores();
          await refresh();
        } catch(error) { fail(error); }
      },180);
    });
  }
  realtime.subscribe((status)=>{
    if(status==='SUBSCRIBED') refresh().catch(fail);
  });
}
function playSound() {
  if(localStorage.getItem('vo-sound')!=='on'||sound?.state!=='running') return;
  const oscillator=sound.createOscillator(), gain=sound.createGain(), t=sound.currentTime;
  oscillator.frequency.setValueAtTime(680,t);
  oscillator.frequency.setValueAtTime(900,t+.10);
  gain.gain.setValueAtTime(.12,t);
  gain.gain.exponentialRampToValueAtTime(.001,t+.3);
  oscillator.connect(gain).connect(sound.destination);
  oscillator.start(t);
  oscillator.stop(t+.31);
}
async function enableSound() {
  if(localStorage.getItem('vo-sound')==='on') {
    localStorage.removeItem('vo-sound');
    if(sound?.state==='running') await sound.suspend();
    flash('Bildiriş səsi söndürüldü');
    return;
  }
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio) throw new Error('Bu cihazda tətbiqdaxili səs dəstəklənmir');
  sound ||= new Audio();
  await sound.resume();
  localStorage.setItem('vo-sound','on');
  playSound();
  flash('Tətbiqdaxili bildiriş səsi aktivdir');
}
const tabs = [
  ['overview','İcmal','⌂'],['jobs','İşlər','☷'],['new','Yeni mövzu','＋'],['plan','Plan','▦'],
  ['shifts','Növbə','◷'],['staff','Komanda','♙'],['stores','Mağazalar','▤'],
];
const action = (name,text,id='',klass='') => `<button type="button" class="${klass}" data-action="${name}" data-id="${html(id)}">${text}</button>`;
const glyph = name=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${name==='bell'?'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4':'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'}"/></svg>`;
function render() {
  if(!state.user) return;
  branding(state.store);
  const previousPins=el('.pin-layer',root);
  const previousLogo=el('.top .mark',root);
  const previousPlan=el('[data-plan-image]',root);
  const previousAvatars=new Map([...root.querySelectorAll('[data-avatar] img[data-path]')].map(img=>[img.dataset.path,img]));
  const unread=state.notifications.filter(n=>!n.seen).length;
  const nav=tabs.filter(([id])=>id==='stores' ? state.admin || manage() || state.stores.length>1 : state.store && (id!=='staff' || manage()) && (id!=='new'||own()));
  const mobile=nav.filter(([id])=>['jobs','new','plan','shifts'].includes(id) || (manage() && id==='overview') || (!state.store && id==='stores'));
  const menu=list=>list.map(([id,title,icon])=>action('nav',`<span aria-hidden="true">${icon}</span> ${title}`,id,state.page===id?'active':'')).join('');
  const logo=shopMedia(mediaPath(state.store?.logo))||'./assets/icon-128.png';
  root.innerHTML=`<header class="top"><div class="row"><img class="mark" src="${html(logo)}" alt=""><strong class="shopname">${html(state.store?.name||'VitrinOps')}</strong></div>
    <div class="row top-actions"><button class="icon" data-action="notifications" aria-label="Bildirişlər${unread?', '+unread+' oxunmayıb':''}">${glyph('bell')}${unread?`<b>${unread>99?'99+':unread}</b>`:''}</button>
      <button class="icon" data-action="profile" aria-label="Profil"><span data-avatar="${own()?.uid||''}">${glyph('user')}</span></button></div></header>
    <div class="shell"><nav class="menu" aria-label="Əsas naviqasiya">${menu(nav)}</nav>
    <main class="content">${page()}</main></div>
    <nav class="bottom" aria-label="Mobil naviqasiya">${menu(mobile)}</nav>`;
  const logoElement=el('.top .mark',root);
  if(previousLogo?.getAttribute('src')===logoElement.getAttribute('src')) logoElement.replaceWith(previousLogo);
  const planImage=el('[data-plan-image]',root);
  if(planImage && previousPlan?.dataset.planImage===planImage.dataset.planImage) planImage.replaceWith(previousPlan);
  renderInstall();
  updateTimers();
  if(state.page==='plan') {
    refreshPlanPins(previousPins);
    fillPlanImage(root);
  }
  fillAvatars(root,previousAvatars);
  syncPlanWakeLock();
}
function page() {
  if(state.page==='stores' || !state.store) return storePage();
  if(state.page==='jobs') return jobsPage();
  if(state.page==='plan') return planPage();
  if(state.page==='shifts') return shiftsPage();
  if(state.page==='staff') return staffPage();
  return overview();
}
function heading(title,subtitle,buttons='') {
  return `<section class="row between"><div class="stack"><h1>${title}</h1><p class="muted">${subtitle}</p></div><div class="row">${buttons}</div></section>`;
}
function overview() {
  const scope=visibleJobs();
  const rank=job=>job.status==='review'?0:statusOf(job)==='late'?1:['handover','return'].includes(job.last_flow_action)?2:job.status==='active'?3:4;
  const open=scope.filter(j=>j.status!=='complete').sort((a,b)=>rank(a)-rank(b)||Date.parse(a.due)-Date.parse(b.due));
  const counters=[['assigned','Gözləyir'],['active','İcradadır'],['review','Yoxlamadadır'],['late','Gecikir']];
  return heading('İcmal',html(state.store.address||roles[state.role]||'Mağaza'),own()?action('new','Yeni mövzu','','primary'):'')+
    `<section class="grid metrics">${counters.map(([key,name])=>`<div class="card metric stack" data-status="${key}"><small>${name}</small><strong>${scope.filter(j=>key==='late'?statusOf(j)==='late':j.status===key).length}</strong></div>`).join('')}</section>
    <section class="card stack"><div class="row between"><h2>Açıq tapşırıqlar</h2>${action('nav','Bütün işlər','jobs')}</div>${jobTable(open.slice(0,8))}</section>
    ${manage()? `<section class="card stack"><h2>Komanda və mağaza</h2><div class="quick-actions">${action('nav','Komanda','staff')}${action('nav','Mağazalar','stores')}${action('feedback','Müştəri rəyi')}</div></section>`:''}`;
}
function visibleJobs() {
  if(['admin','owner','manager','lead'].includes(state.role)) return state.jobs;
  return state.jobs.filter(j=>[j.creator,j.assignee,j.reviewer].includes(state.user.id));
}
function jobsPage() {
  const jobs=visibleJobs().filter(j=>state.filter==='all' || (state.filter==='late' ? statusOf(j)==='late' : j.status===state.filter));
  const shift=openShift();
  const next=state.role==='worker'? `<section class="card row between"><strong>${shift?(shift.paused?'Fasilədəsən':'Növbədəsən'):'Növbə başlamayıb'}</strong>${action('nav',shift?'Növbəyə bax':'Növbəyə keç','shifts')}</section>`:'';
  return heading(state.role==='worker'?'İşlərim':'Tapşırıqlar',state.role==='worker'?'':'Məsul, son vaxt və status',own()?action('new','Yeni mövzu','','primary'):'')+next+
    `<section class="card stack"><div class="job-filters">${[['all','Hamısı'],...Object.entries(labels)].map(([key,title])=>action('filter',title,key,state.filter===key?'active':'')).join('')}</div>${jobTable(jobs)}</section>`;
}
function jobTable(jobs) {
  if(!jobs.length) return '<p class="muted">Bu siyahıda tapşırıq yoxdur.</p>';
  return `<div class="job-list">${jobs.map(j=>{
    const review=j.status==='review', mine=j.assignee===state.user.id;
    const responsible=review?j.reviewer:j.assignee;
    const next=j.last_flow_action==='handover'?'Təhvil gözləyir':j.last_flow_action==='return'?'Düzəliş gözləyir':review?'Nəticəni yoxla':j.status==='active'?'Nəticəni göndər':j.status==='complete'?'Tarixçəyə bax':mine?'Zona QR-sini oxut':'İcraçını gözlə';
    return `<article class="job-row"><div class="job-main">${action('job',html(j.title),j.id,'job-title')}<small title="${html(findZone(j.zone)?.name)}">${html(findZone(j.zone)?.name||'—')}</small></div>
      <div class="job-state">${badge(j.status)}${statusOf(j)==='late'?badge('late'):''}</div>
      <small class="job-owner">Məsul · ${html(personName(responsible))}</small><small class="job-time">${stamp(j.due)}</small>
      <small>${next}</small><small class="job-time">${timer(j)}</small></article>`;
  }).join('')}</div>`;

}
function timer(j) {
  return `<span data-timer="${j.elapsed}" data-start="${html(j.started||'')}">${seconds(j.elapsed)}</span>`;
}
function updateTimers() {
  const now=Date.now();
  for(const node of document.querySelectorAll('[data-timer]')) {
    const started=Date.parse(node.dataset.start);
    node.textContent=seconds(Number(node.dataset.timer)+(started?Math.max(0,Math.floor((now-started)/1000)):0));
  }
}
async function compressed(file,maxSide,maxBytes,avatar=false) {
  if(!file.size || file.size>25*1024*1024) throw new Error('Şəkil faylı 25 MB-dan kiçik olmalıdır');
  let uri=URL.createObjectURL(file);
  const image=new Image();
  try {
    image.src=uri;
    try {
      await image.decode();
    } catch(error) {
      if(!avatar || !(/\.hei[cf]$/i.test(file.name)||/^image\/hei[cf]/i.test(file.type))) throw error;
      try {
        const {heicTo}=await import('./heic-to.min.js');
        const jpeg=await heicTo({blob:file,type:'image/jpeg',quality:.87});
        URL.revokeObjectURL(uri);
        uri=URL.createObjectURL(jpeg);
        image.src=uri;
        await image.decode();
      } catch {
        throw new Error('HEIC/HEIF şəkli oxunmadı. Faylın açıldığını yoxla.');
      }
    }
    const ratio=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#f5f8ff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.84,.7,.54,.36,.22]) {
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(blob?.size<=maxBytes) return blob;
    }
    throw new Error('Şəkli uyğun ölçüyə salmaq mümkün olmadı');
  } finally { URL.revokeObjectURL(uri); }
}
async function upload(bucket,path,file,maxSide=1280,maxBytes=420000) {
  const blob=await compressed(file,maxSide,maxBytes,bucket==='vo-avatars');
  errorOf(await db.storage.from(bucket).upload(path,blob,{contentType:'image/jpeg',upsert:false}));
  return path;
}
function newJob(assignee) {
  if(!own()) throw new Error('Əvvəl mağazada şəxsi işçi hesabı yarat');
  if(!state.zones.length) throw new Error('Əvvəl mağazaya zona əlavə et');
  const s=state.store.id;
  const people=state.people.filter(p=>p.enabled);
  const reviewers=people.filter(p=>p.role!=='worker');
  const assignment=state.role!=='worker' ? select('İcraçı','assignee',`<option value="" disabled ${assignee?'':'selected'}>İcraçını seç</option>`+options(people.filter(p=>p.uid!==state.user.id),'uid','name',assignee),'required')+
    select('Yoxlayan','reviewer',options(reviewers,'uid','name',state.user.id)) : '<p class="muted">Mövzu şöbə məsuluna yönləndiriləcək.</p>';
  const photos=[];
  const now=Date.now();
  editor(state.role==='worker'?'Yeni mövzu':'Tapşırıq təyin et',input('Tapşırığın adı','title','','text','required minlength="2" maxlength="120"')+
    select('Zona','zone',options(state.zones.map(z=>({...z,label:`${z.department} · ${z.name}`})),'id','label'),'required')+assignment+
    `<div class="grid">${input('Planlaşdırılan başlama','planned',localDate(now),'text','data-local-date')}${input('Son vaxt','due',localDate(now+60*60000),'text','required data-local-date')}</div>`+
    note('note')+(state.role==='worker'?cameraFields():''),
    async form=>{
      if(state.role!=='worker'&&value(form,'assignee')===value(form,'reviewer')) throw new Error('İcraçı və yoxlayan fərqli olmalıdır');
      const id=crypto.randomUUID();
      if(state.role==='worker'&&!photos.length) throw new Error('Ən az bir foto çək');
      stopScan();
      const paths=await uploadEvidence(s,id,photos);
      await rpc('vo_job_create',{i:id,s,z:value(form,'zone'),t:value(form,'title'),n:value(form,'note'),a:nullable(form,'assignee'),r:nullable(form,'reviewer'),d:date(form,'due'),p:paths,ps:value(form,'planned')?date(form,'planned'):null});
      state.page='jobs'; await refresh(); flash('Mövzu yaradıldı');
    },'Mövzunu göndər');
  if(state.role==='worker') prepareEvidenceCamera(photos);
}
async function uploadEvidence(store,job,photos) {
  return Promise.all(photos.map(async photo=>{
    const path=`${store}/${state.user.id}/${job}/${crypto.randomUUID()}.jpg`;
    errorOf(await db.storage.from('vo-evidence').upload(path,photo,{contentType:'image/jpeg',upsert:false}));
    return path;
  }));
}
function cameraFields() {
  return `<section class="stack"><small>Kameradan 1–2 foto çək.</small><div id="photo-previews" class="grid"></div><button type="button" id="photo-open">Kameranı aç</button><div id="photo-camera" class="stack" hidden><video playsinline muted></video><button type="button" id="photo-shot">Foto çək</button></div></section>`;
}
function prepareEvidenceCamera(photos) {
  const camera=el('#photo-camera',modal), video=el('video',camera);
  const previews=el('#photo-previews',modal), open=el('#photo-open',modal), shot=el('#photo-shot',modal);
  const previewURLs=[];
  const clear=()=>previewURLs.splice(0).forEach(url=>URL.revokeObjectURL(url));
  function draw() {
    clear();
    previews.replaceChildren(...photos.map((blob,index)=>{
      const frame=document.createElement('div'), image=new Image(), remove=document.createElement('button');
      frame.className='photo-frame';
      const show=document.createElement('button');show.type='button';show.className='photo-open';
      image.className='media';
      image.alt=`İş yerinin fotosu ${index+1}`;
      image.src=URL.createObjectURL(blob);
      previewURLs.push(image.src);
      remove.type='button';remove.className='photo-remove';remove.textContent='×';remove.setAttribute('aria-label',`Foto ${index+1}-i sil`);
      remove.onclick=()=>{photos.splice(index,1);draw();};
      show.append(image);show.onclick=()=>zoomPhoto(image.src,show);frame.append(show,remove);
      return frame;
    }));
    open.disabled=photos.length>=2;
  }
  modal.addEventListener('close',clear,{once:true});
  open.onclick=async()=>{
    if(!navigator.mediaDevices?.getUserMedia) return fail(new Error('Kamera üçün HTTPS tələb olunur'));
    open.disabled=true;
    try {
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
      if(!video.isConnected||!modal.open){stream.getTracks().forEach(track=>track.stop());return;}
      scanStream=stream;
      video.srcObject=stream;
      camera.hidden=false;
      await video.play();
    } catch(error) {stopScan();camera.hidden=true;open.disabled=false;fail(error);}
  };
  shot.onclick=async()=>{
    if(!video.videoWidth || photos.length>=2 || shot.disabled) return;
    shot.disabled=true;
    try {
      const canvas=document.createElement('canvas'), ratio=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
      canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);
      canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);
      let captured;
      for(const quality of [.83,.67,.50,.34,.20]) {
        captured=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if(captured?.size<=420000) break;
      }
      if(!captured||captured.size>420000) throw new Error('Foto ölçüsünü azaltmaq mümkün olmadı');
      photos.push(captured);
      stopScan();camera.hidden=true;draw();
    } catch(error) {fail(error);} finally {shot.disabled=false;}
  };
}
async function jobDetail(id,live=false) {
  const job=state.jobs.find(j=>j.id===id);
  if(!job) throw new Error('Tapşırıq tapılmadı');
  const records=await rows(db.from('vo_history').select('*').eq('job',id).order('id'));
  const photos=await Promise.all([...job.photos,...(job.result_photos||[])].map(async path=>(await db.storage.from('vo-evidence').createSignedUrl(path,45)).data?.signedUrl));
  if(live&&(!modal.open||modal.dataset.job!==id)) return;
  const mine=job.assignee===state.user.id;
  const controls=[];
  if(mine && job.status==='assigned') {
    controls.push((job.last_flow_action==='handover'||records.at(-1)?.action==='handover') ? action('accept','Təhvili qəbul et',id,'primary') : action('scan','QR oxut və başla',id,'primary'));
  }
  if(mine && job.status==='active') controls.push(action('finish','QR oxut və bitir',id,'primary'));
  if(!mine && job.status==='review' && (job.reviewer===state.user.id || manage())) controls.push(action('approve','Təsdiqlə',id,'primary'),action('return','Düzəlişə qaytar',id));
  if(['assigned','active'].includes(job.status)) {
    if(manage()||state.role==='lead') controls.push(action('handover','Yönləndir / təhvil ver',id));
    if(mine&&!job.requested_minutes&&job.last_flow_action!=='handover') controls.push(action('extension','Əlavə vaxt istə',id));
    if(job.requested_minutes&&(manage()||job.reviewer===state.user.id)) controls.push(action('extend','Vaxtı uzat',id),action('deny','Sorğunu rədd et',id));
  }
  dialog(job.title,`<div class="row">${badge(statusOf(job))}<span>İcra · ${timer(job)}</span>${job.review_started?`<span>Yoxlama · ${timer({elapsed:job.review_elapsed||0,started:job.status==='review'?job.review_started:null})}</span>`:''}</div><p>${html(job.note)}</p>
    <dl class="detail-facts"><div class="fact-zone"><dt>Zona</dt><dd>${html(findZone(job.zone)?.name)}</dd></div><div class="fact-worker"><dt>İcraçı</dt><dd>${html(personName(job.assignee))}</dd></div><div class="fact-review"><dt>Yoxlayan</dt><dd>${html(personName(job.reviewer))}</dd></div><div><dt>Plan</dt><dd>${stamp(job.planned_start)}</dd></div><div><dt>Son vaxt</dt><dd>${stamp(job.due)}</dd></div></dl>
    ${job.requested_minutes?`<p>Əlavə vaxt sorğusu · ${job.requested_minutes} dəqiqə</p>`:''}
    ${job.self_quality?`<p>İcraçının öz qiyməti · ${quality.find(q=>q.id===job.self_quality)?.name}</p>`:''}
    ${job.quality?`<p>Yoxlayanın qiyməti · ${quality.find(q=>q.id===job.quality)?.name}</p>`:''}
    <div class="row">${controls.join('')}</div><div class="job-photos">${photos.filter(Boolean).map(src=>action('zoom-photo',`<img class="media" src="${html(src)}" alt="Tapşırıq fotosunu böyüt">`,src,'photo-open')).join('')}</div>
    ${photos.some(Boolean)?'':'<small>Foto keçidi mövcud deyil. Tapşırıq fotoları 24 saat saxlanılır.</small>'}
    <section class="stack"><h2>İş tarixçəsi</h2>${records.map(row=>`<div class="timeline"><strong>${audit[row.action]||html(row.action)}</strong> · ${html(personName(row.actor))}<br>
    <small>${stamp(row.happened)}${row.note ? ' · '+html(row.note.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,uid=>person(uid)?.name||uid)) : ''}</small></div>`).join('')}</section>`);
  modal.dataset.job=id;
  modal.dataset.jobVersion=String(job.version);
}
async function step(job,act,extra={}) {
  await rpc('vo_job_step',{i:job.id,v:job.version,act,...extra});
  await refresh();
  if(modal.open) modal.close();
  flash(audit[act]);
}
function stopScan() {
  if(scanFrame) cancelAnimationFrame(scanFrame);
  scanFrame=null;
  scanStream?.getTracks().forEach(track=>track.stop());
  scanStream=null;
}
async function scanner(job,act,n='',amount=null,photos=[]) {
  if(!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera üçün HTTPS üzərindən daxil ol');
  dialog('Zona QR kodu',`<p class="muted">Kameranı ${html(findZone(job.zone)?.name)} zonasının QR koduna tut.</p><video playsinline muted></video><p id="scan-message" role="status">Kamera açılır…</p>`);
  const video=el('video',modal);
  try {
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(!modal.open||!video.isConnected) { stream.getTracks().forEach(track=>track.stop()); return; }
    scanStream=stream;
    video.srcObject=stream;
    await video.play();
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d',{willReadFrequently:true});
    const message=el('#scan-message',modal);
    const prefix='vitrinops:1:'+job.zone+':';
    let lastRead=0, rejectedCode, uploaded;
    message.textContent='QR kodunu çərçivəyə gətir';
    const read=async time=>{
      if(!scanStream) return;
      if(time-lastRead>150 && video.videoWidth) {
        lastRead=time;
        canvas.width=Math.min(video.videoWidth,680);
        canvas.height=Math.round(video.videoHeight*canvas.width/video.videoWidth);
        context.drawImage(video,0,0,canvas.width,canvas.height);
        const pixels=context.getImageData(0,0,canvas.width,canvas.height);
        const code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})?.data;
        if(code?.startsWith(prefix) && code!==rejectedCode) {
          message.textContent='Kod yoxlanır…';
          try {
            if(act==='finish') {
              uploaded ||= await uploadEvidence(job.store,job.id,photos);
              await rpc('vo_job_finish',{i:job.id,v:job.version,qr:code,n,amount,p:uploaded});
              modal.close(); await refresh(); flash(audit.finish);
            } else await step(job,act,{qr:code,n,amount});
            return;
          }
          catch(error) { rejectedCode=code; message.textContent=error.message+' Yenidən cəhd etmək üçün kameranı bağla.'; }
        } else if(code && !code.startsWith(prefix)) message.textContent='Bu kod tapşırığın zonasına aid deyil.';
      }
      if(scanStream) scanFrame=requestAnimationFrame(read);
    };
    scanFrame=requestAnimationFrame(read);
  } catch(error) {
    stopScan();
    throw new Error('Kamera açıla bilmədi. Brauzerin kamera icazəsini yoxla.');
  }
}

function storePage() {
  const companies=state.companies;
  return heading('Mağazalar','Şirkətləri, filialları, görünüşü və abunələri idarə et.',state.admin?action('company','Yeni şirkət','','primary')+action('store-edit','Yeni mağaza'):'')+
    (companies.length ? companies.map(c=>`<section class="card stack admin-company"><div class="row between"><div><h2>${html(c.name)}</h2><small>${plans[c.plan]} · ${html(c.monthly_fee)} AZN / ay ${c.paid_until?' · '+html(c.paid_until):''}</small></div>${state.admin?action('company','Abunə və şirkət',c.id):''}</div>
    ${state.stores.filter(s=>s.company===c.id).map(s=>`<div class="admin-branch"><span><strong>${html(s.name)}</strong><br><small>${html(s.address||s.slug)}</small></span><div class="row">${action('choose','Aç',s.id)}${action('store-edit','Düzəliş',s.id)}${action('copy','Giriş linki',s.slug)}</div></div>`).join('')||'<p class="muted">Filial əlavə edilməyib.</p>'}</section>`).join('') :
    `<section class="card stack">${state.stores.length ? state.stores.map(s=>action('choose',html(s.name),s.id)).join('') : '<p>Hesabına mağaza bağlanmayıb.</p>'}</section>`);
}
function companyEditor(id) {
  const c=state.companies.find(row=>row.id===id);
  editor(c?'Şirkət və abunə':'Yeni şirkət',
    input('Şirkət adı','name',c?.name,'text','required')+
    select('Abunə statusu','plan',options(Object.entries(plans).map(([id,name])=>({id,name})),'id','name',c?.plan))+
    input('Ödənişin son tarixi','end',c?.paid_until,'date')+
    input('Aylıq məbləğ (AZN)','fee',c?.monthly_fee??0,'number','min="0" step=".01" required'),
    async f=>{
      await rpc('vo_company_save',{i:id||null,n:value(f,'name'),p:value(f,'plan'),d:nullable(f,'end'),f:number(f,'fee')});
      await loadStores(); render(); flash('Şirkət yadda saxlanıldı');
    });
}
function storeEditor(id) {
  const s=state.stores.find(row=>row.id===id);
  if(!s&&!state.companies.length) throw new Error('Əvvəl şirkət yarat');
  const old={logo:mediaPath(s?.logo),banner:mediaPath(s?.banner),plan:mediaPath(s?.plan_image)};
  const picker=(kind,title)=>imagePicker(title,kind,kind==='logo'&&!old.logo)+
    (kind!=='logo'&&old[kind]?`<label class="media-remove"><input type="checkbox" name="remove-${kind}"> Cari ${kind==='banner'?'banneri':'çertyoju'} sil</label>`:'');
  editor(s?'Mağaza profili':'Yeni mağaza',
    (s?'':select('Şirkət','company',options(state.companies,'id','name'))) +
    `<div class="store-identity">${input('Mağaza adı','name',s?.name,'text','required')}
    ${input('Giriş kodu','slug',s?.slug,'text','pattern="[a-z0-9]+(-[a-z0-9]+)*" required placeholder="meyveci"')}</div>`+
    input('Ünvan','address',s?.address)+input('Əlaqə telefonu','phone',s?.phone,'tel')+
    `<div class="grid">${input('Əsas rəng','color',s?.color||'#2563eb','color')}${input('Vurğu rəngi','accent',s?.accent||'#f97316','color')}</div>`+
    `<div class="pair">${input('En, metr','width',s?.width_m||20,'number','min="1" max="1000" step=".1" required')}${input('Dərinlik, metr','depth',s?.depth_m||14,'number','min="1" max="1000" step=".1" required')}</div>`+
    `<div class="pair">${input('Plan mərkəzi · enlik','lat',s?.latitude,'number','min="-90" max="90" step="any"')}${input('Plan mərkəzi · uzunluq','lng',s?.longitude,'number','min="-180" max="180" step="any"')}</div>`+
    '<small>En və dərinlik plandakı iki üfüqi ölçüdür. Tavan hündürlüyü lazım deyil.</small><button type="button" id="use-center">Olduğum yeri planın mərkəzi et</button>'+
    picker('logo','Mağaza loqosu')+(s?picker('banner','Giriş banneri (7:3)')+picker('plan','Mövcud çertyoj (istəyə görə)'):''),
    async f=>{
      if(!old.logo&&!f.get('logo')?.size) throw new Error('Mağaza loqosu tələb olunur');
      const existing={...old}, uploaded=[];
      let chosen;
      try {
        for(const kind of ['logo','banner','plan']){
          const file=f.get(kind);
          if(!file?.size) continue;
          const bucket=kind==='plan'?'vo-plans':'vo-brand';
          const folder=s?`${kind}/${s.id}`:`new-logo/${state.user.id}`;
          existing[kind]=await upload(bucket,`${folder}/${crypto.randomUUID()}.jpg`,file,kind==='logo'?512:1280);
          uploaded.push({bucket,path:existing[kind]});
        }
        chosen=await rpc('vo_store_save',{i:s?.id??null,c:s?.company||value(f,'company'),n:value(f,'name'),sl:value(f,'slug'),a:value(f,'address'),ph:value(f,'phone'),
          co:value(f,'color'),ac:value(f,'accent'),lo:existing.logo,ba:existing.banner,pi:existing.plan,wm:number(f,'width'),dm:number(f,'depth'),lat:number(f,'lat'),lng:number(f,'lng')});
      } catch(error) {
        await Promise.allSettled(uploaded.map(removeMedia));
        throw error;
      }
      const removeBanner=f.has('remove-banner')&&existing.banner===old.banner;
      const removePlan=f.has('remove-plan')&&existing.plan===old.plan;
      if(s&&(removeBanner||removePlan)) await rpc('vo_clear_store_media',{s:s.id,banner_path:removeBanner?old.banner:null,plan_path:removePlan?old.plan:null});
      const cleaned=!s||await cleanRetiredMedia(s.id,false);
      const previous=state.store?.id;
      await loadStores(chosen); await refresh();
      if(previous!==state.store?.id) subscribe();
      flash(cleaned?'Mağaza yadda saxlanıldı':'Mağaza saxlanıldı. Köhnə faylların təmizlənməsi növbəti saxlamada təkrarlanacaq.');
    });
  el('#use-center',modal).onclick=()=>{
    if(!navigator.geolocation) return flash('Cihazda məkan xidməti yoxdur');
    navigator.geolocation.getCurrentPosition(position=>{
      const form=el('#edit',modal);
      if(!form?.elements.lat) return;
      form.elements.lat.value=position.coords.latitude.toFixed(7);
      form.elements.lng.value=position.coords.longitude.toFixed(7);
      flash(`Mərkəz seçildi · telefon dəqiqliyi ±${Math.round(position.coords.accuracy)} m`);
    },()=>flash('Məkan alınmadı. Cihaz icazəsini yoxla.'),{enableHighAccuracy:true,timeout:15000});
  };
}
async function feedback(rotate=false) {
  if(!manage()) throw new Error('Səlahiyyət yoxdur');
  const s=state.store.id;
  const token=await rpc('vo_feedback_link',{s,rotate});
  const link=new URL('./',location.href);
  link.searchParams.set('store',state.store.slug);
  link.searchParams.set('feedback',token);
  const since=new Date(Date.now()-30*86400000).toISOString();
  const counters=await Promise.all(['yes','neutral','no'].map(async score=>{
    const response=await db.from('vo_feedback').select('id',{count:'exact',head:true}).eq('store',s).eq('score',score).gte('created',since);
    errorOf(response);return response.count;
  }));
  dialog('Müştəri rəyi',`<p>Son 30 gün · Bəli ${counters[0]} · Orta ${counters[1]} · Xeyr ${counters[2]}</p>
  <p class="muted">Kassa ekranında rəy linkini aç. Rəy anonim saxlanılır.</p>
  <p><a href="${html(link.href)}" target="_blank" rel="noopener">Müştəri ekranını aç</a></p>
  <div class="row">${action('copy-link','Kassa linkini kopyala',link.href,'primary')}${action('feedback-rotate','Kassa linkini dəyiş','','danger')}</div>`);
}
function staffPage() {
  return heading('Komanda','Mağaza üzrə şəxsi hesablar, vəzifələr və giriş.',action('staff-add','İşçi əlavə et','','primary'))+
    `<section class="card table staff-list"><table><thead><tr><th>İşçi</th><th>Telefon</th><th>Vəzifə</th><th>İş nəticələri</th><th>Əməliyyat</th></tr></thead><tbody>${state.people.map(p=>
      `<tr><td>${html(p.name)}</td><td>${html(p.phone)}</td><td>${html(p.title||roles[p.role])}</td><td>${action('performance','Göstəricilər',p.uid)}</td><td class="row">${action('staff-edit','Düzəliş',p.uid)}${action('staff-reset','Şifrə təyin et',p.uid)}</td></tr>`).join('')}</tbody></table>${state.people.length?'':'<p class="muted">Hesab əlavə olunmayıb.</p>'}</section>`;
}
async function performance(uid) {
  const member=person(uid);
  const jobs=await rows(db.from('vo_jobs').select('id,title,status,elapsed,quality,due,completed').eq('store',state.store.id).eq('assignee',uid).order('created',{ascending:false}).limit(500));
  const finished=jobs.filter(j=>j.status==='complete');
  const onTime=finished.filter(j=>Date.parse(j.completed)<=Date.parse(j.due)).length;
  const rated=finished.filter(j=>j.quality);
  const mean=rated.length?(rated.reduce((sum,j)=>sum+j.quality,0)/rated.length).toFixed(1):'—';
  dialog(member.name,`<p>Son ${jobs.length} tapşırıq · Tamamlanıb ${finished.length} · Vaxtında ${onTime}</p>
   <p>Yoxlama üzrə orta qiymət · ${mean}/4 · ${rated.length} yoxlama</p>
   <div class="stack scroll">${finished.map(j=>`<p class="timeline">${html(j.title)}<br><small>${seconds(j.elapsed)} · ${stamp(j.completed)}</small></p>`).join('')}</div>`);
}
function staffEditor(id) {
  const p=person(id);
  const allowed=state.role==='admin'?['owner','manager','lead','worker']:state.role==='owner'?['manager','lead','worker']:['lead','worker'];
  editor(p?'İşçi profili':'Yeni işçi hesabı',
    input('Ad və soyad','name',p?.name,'text','required maxlength="120"')+
    input('Telefon nömrəsi','phone',p?.phone,'tel',p?'readonly':'required placeholder="+994 …"')+
    input('Vəzifə','title',p?.title,'text','maxlength="80"')+
    select('Sistem rolu','role',options(allowed.map(id=>({id,name:roles[id]})),'id','name',p?.role||'worker'))+
    (p?'':input('Müvəqqəti şifrə','password','','password','required minlength="12" maxlength="72"')),
    async f=>{
      await edge({action:p?'edit_staff':'create_staff',store:state.store.id,uid:p?.uid,name:value(f,'name'),phone:value(f,'phone'),title:value(f,'title'),role:value(f,'role'),password:f.get('password')});
      await refresh(); flash('İşçi hesabı yadda saxlanıldı');
    });
}
const shiftCycles={once:'Tək dəfəlik',daily:'Hər gün',weekly:'Həftə günləri','2on2off':'2 gün iş / 2 gün istirahət',alternate:'1 gündüz / 1 gecə'};
const shiftKinds=[{id:'day',name:'Gündüz'},{id:'night',name:'Gecə'}];
function durationText(minutes) {
  const hours=Math.floor(minutes/60), remainder=minutes%60;
  return [hours?`${hours} saat`:'',remainder||!hours?`${remainder} dəqiqə`:''].filter(Boolean).join(' ');
}
function durationFields(label,name,minutes,maxHours) {
  return `<fieldset class="duration-fields"><legend>${label}</legend><div class="pair">${input('Saat',name+'_hours',Math.floor(minutes/60),'number',`required min="0" max="${maxHours}" step="1"`)}${input('Dəqiqə',name+'_minutes',minutes%60,'number','required min="0" max="59" step="1"')}</div></fieldset>`;
}
const durationMinutes=(form,name)=>60*number(form,name+'_hours')+number(form,name+'_minutes');
function breakRuleText(policy) {
  if(!policy.break_minutes) return 'Plan üzrə fasilə nəzərdə tutulmur.';
  const limit=policy.break_after?`${durationText(policy.break_after)} və daha uzun növbələr üçün`:'Bütün növbələr üçün';
  return `${limit} ${durationText(policy.break_minutes)} ${policy.paid?'ödənişli':'ödənişsiz'} fasilə`;
}
const shiftDefaults={day:'06:00',night:'22:00',early:15,late:15,break_after:360,break_minutes:30,paid:false};
const shiftDays=['B.e.','Ç.a.','Ç.','C.a.','C.','Ş.','B.'];
const bakuClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const shiftLocal=value=>bakuClock.format(new Date(value)).replace(' ','T');
const shiftStampDay=value=>shiftLocal(value).slice(0,10);
function shiftDate(form,key) {
  const parts=/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(value(form,key));
  if(!parts) throw new Error('Tarixi gg.aa.iiii ss:dd formatında yaz');
  const [,day,month,year,hour,minute]=parts;
  const iso=`${year}-${month}-${day}T${hour}:${minute}`;
  const time=new Date(iso+'+04:00');
  if(!Number.isFinite(+time)||shiftLocal(time)!==iso) throw new Error('Tarix və saatı yoxla');
  return time.toISOString();
}
function writeShiftDate(field,iso) {
  field.value=`${iso.slice(8,10)}.${iso.slice(5,7)}.${iso.slice(0,4)} ${iso.slice(11,16)}`;
}
const scheduleAdmin=()=>rpc('vo_schedule_admin',{s:state.store.id});
const shiftKindOptions=(kind='day')=>options(shiftKinds,'id','name',kind);
function shiftStatus(s) {
  const {source,review,arrival}=s.vo_schedule||{};
  return [s.ended?'Bitib':s.paused?'Fasilə':s.started?'Aktiv':'Planlı',
    source==='unplanned'?(review==='pending'?'Plansız giriş':review==='corrected'?'Plan düzəldilib':'Plansız giriş təsdiqlənib'):'',
    arrival==='late'?'Gec giriş':arrival==='early'?'Erkən giriş':''].filter(Boolean);
}
async function scheduleEditor({shift,rule,scope='one'}={}) {
  const store=state.store.id;
  const {policy,templates}=await scheduleAdmin();
  const selected=shift?.uid||rule?.uid;
  const day=rule?[rule.first_day,shiftStampDay(Date.now())].sort().at(-1):null;
  const start=shift?.expected_start?shiftLocal(shift.expected_start):rule?`${day}T${rule.starts.slice(0,5)}`:shiftLocal(Date.now());
  const startTime=+new Date(start+'+04:00');
  const mins=rule?.minutes||(shift?Math.round((Date.parse(shift.expected_end)-Date.parse(shift.expected_start))/60000):480);
  const end=shift?.expected_end?shiftLocal(shift.expected_end):shiftLocal(startTime+mins*60000);
  const hour=start.slice(-5);
  const isNight=policy.night>policy.day?hour>=policy.night||hour<policy.day:hour>=policy.night&&hour<policy.day;
  const kind=shift?.vo_schedule?.kind||rule?.kind||(isNight?'night':'day');
  const people=state.people.filter(p=>p.enabled);
  const cycles=Object.entries(shiftCycles).map(([id,name])=>({id,name}));
  const one=shift||rule&&scope==='one';
  editor(shift||rule?'Növbə düzəlişi':'Növbə planlaşdır',
    (selected?`<p><strong>${html(personName(selected))}</strong></p>`:select('İşçi','employee',options(people,'uid','name'),'required')+
      '<details class="schedule-extra"><summary>Əlavə işçilər seç</summary><div class="schedule-checks">'+
      people.map(p=>`<label><input type="checkbox" name="extra" value="${html(p.uid)}"> ${html(p.name)}</label>`).join('')+'</div></details>')+
    select('Növbə tipi','kind',shiftKindOptions(kind))+
    (templates.length?select('Şirkət şablonu','template','<option value="">Şablon seç</option>'+templates.map((t,i)=>`<option value="${i}">${html(t.name)} · ${durationText(t.minutes)}</option>`).join('')):'')+
    '<div class="schedule-duration" aria-label="Müddət">'+[2,4,6,8,10].map(h=>`<button type="button" data-hours="${h}" aria-pressed="${mins===h*60}">${h} saat</button>`).join('')+'</div>'+
    `<div class="pair">${input('Başlama · Bakı','start',start,'text','required data-local-date')}${input('Bitmə · Bakı','end',end,'text','required data-local-date')}</div>`+
    (one?'':select('Təkrarlanma','cycle',options(rule?cycles.filter(c=>c.id!=='once'):cycles,'id','name',rule?.cycle||'once'))+
      `<div class="schedule-checks" id="schedule-days" hidden>${shiftDays.map((d,i)=>`<label><input type="checkbox" name="weekdays" value="${i+1}" ${rule?.days?.includes(i+1)?'checked':''}> ${d}</label>`).join('')}</div>`)+
    `<details class="schedule-extra"><summary>Fasilə qaydası və qeyd</summary><p><small>${breakRuleText(policy)}</small></p>${input('Qeyd','note',rule?.note||shift?.vo_schedule?.note||'','text','maxlength="500"')}</details>`,
    async f=>{
      const begins=shiftDate(f,'start'),finishes=shiftDate(f,'end');
      const extras=f.getAll('extra');
      const employees=selected?[selected]:extras.length?[...new Set([value(f,'employee'),...extras])]:[value(f,'employee')];
      await rpc('vo_schedule_save',{s:store,employees,begins,finishes,cycle_name:value(f,'cycle')||'once',
        weekdays:f.getAll('weekdays').map(Number),shift_kind:value(f,'kind'),memo:value(f,'note'),
        rule_id:rule?.id||null,shift_key:shift?String(shift.id):null,scope,
        occurrence_day:rule&&scope==='one'?shiftStampDay(begins):null});
      await refresh(); flash('Növbə yadda saxlanıldı');
    });
  const form=el('#edit',modal);
  let duration=mins;
  function updateEnd(){
    if(!duration) return;
    try {
      const start=Date.parse(shiftDate(new FormData(form),'start'));
      writeShiftDate(form.elements.end,shiftLocal(start+duration*60000));
    } catch { /* Tarix yazılıb tamamlananda hesablanır. */ }
  }
  function setDuration(minutes){
    duration=minutes;
    for(const button of form.querySelectorAll('[data-hours]')) button.setAttribute('aria-pressed',String(Number(button.dataset.hours)*60===duration));
    updateEnd();
  }
  function applyKind(kind){
    const field=form.elements.start;
    if(!one) {
      field.value=field.value.slice(0,-5)+policy[kind];
      updateEnd();
    }
  }
  form.elements.kind.addEventListener('change',()=>applyKind(form.elements.kind.value));
  if(form.elements.template) form.elements.template.addEventListener('change',()=>{
    if(form.elements.template.value==='') return;
    const template=templates[Number(form.elements.template.value)];
    form.elements.kind.value=template.kind;
    form.elements.kind.dispatchEvent(new Event('change'));
    setDuration(template.minutes);
  });
  form.elements.start.addEventListener('change',updateEnd);
  form.elements.end.addEventListener('change',()=>setDuration(null));
  for(const button of form.querySelectorAll('[data-hours]')) button.onclick=()=>setDuration(Number(button.dataset.hours)*60);
  if(form.elements.cycle) {
    const syncDays=()=>{el('#schedule-days',form).hidden=form.elements.cycle.value!=='weekly';};
    form.elements.cycle.addEventListener('change',syncDays);syncDays();
  }
}
async function scheduleSettings() {
  const data=await scheduleAdmin();
  const p=data.policy;
  const list=data.rules.map(r=>`<div class="schedule-rule"><div><strong>${html(personName(r.uid))}</strong><small>${html(shiftCycles[r.cycle])} · ${html(r.starts.slice(0,5))} · ${durationText(r.minutes)} · ${html(r.first_day)}${r.last_day?' – '+html(r.last_day):''}</small></div>
    ${r.last_day?'':action('schedule-once','Bir günü dəyiş',r.id)+action('schedule-future','Davamını dəyiş',r.id)+action('schedule-history','Tarixçə',r.id)}</div>`).join('');
  dialog('Növbə qaydaları',`<div class="row">${action('schedule-policy','Filial qaydaları')}${['admin','owner'].includes(state.role)?action('schedule-template','Şirkət üçün növbə şablonu'):''}</div>
    <p><small>Gecə ${html(p.night)}–${html(p.day)} · giriş həddi −${p.early}/+${p.late} dəq</small></p><p><small>${breakRuleText(p)}</small></p>
    <h3>Davamlı qrafiklər</h3>${list||'<p>Davamlı qrafik yoxdur.</p>'}`);
}
async function schedulePolicy(){
  const {policy:p}=await scheduleAdmin(), s=state.store.id;
  editor('Filialın növbə qaydaları',
    `<div class="pair">${input('Gündüz başlayır','day',p.day,'time','required')}${input('Gecə başlayır','night',p.night,'time','required')}</div>
    <div class="pair">${input('Erkən giriş həddi (dəq)','early',p.early,'number','min="0" max="120" required')}${input('Gec giriş həddi (dəq)','late',p.late,'number','min="0" max="120" required')}</div>
    ${durationFields('Fasilə üçün minimum növbə müddəti','break_after',p.break_after,24)}
    ${durationFields('Bir fasilənin müddəti','break_length',p.break_minutes,3)}
    <small>Məsələn, minimum 6 saat və fasilə müddəti 30 dəqiqə seçilsə, 6 saatlıq və daha uzun növbələr üçün fasilə nəzərdə tutulur.</small>
    <label class="schedule-check"><input name="paid" type="checkbox" ${p.paid?'checked':''}> Ödənişli fasilə</label>`,async f=>{
    const break_after=durationMinutes(f,'break_after'), break_minutes=durationMinutes(f,'break_length');
    if(break_after>1440||break_minutes>180) throw new Error('Minimum növbə müddəti ən çox 24 saat, fasilə isə ən çox 3 saat ola bilər.');
    await rpc('vo_schedule_admin',{s,cfg:{day:value(f,'day'),night:value(f,'night'),early:number(f,'early'),late:number(f,'late'),
      break_after,break_minutes,paid:f.has('paid')}});
    flash('Filial qaydaları saxlanıldı');
  });
}
function scheduleTemplate(){
  const s=state.store.id;
  editor('Şirkət üçün növbə şablonu',
    '<p class="muted">Gündüz və ya gecə növbəsinin növünü və müddətini yadda saxla. Şirkətin filiallarında «Növbə planlaşdır» pəncərəsində şablonu seçəndə bu sahələr avtomatik dolur.</p>'+
    input('Şablon adı','name','','text','required maxlength="60" placeholder="Məsələn, Gündüz · 8 saat"')+
    select('Növbə tipi','kind',shiftKindOptions())+
    durationFields('Növbənin müddəti','length',480,16),async f=>{
    const minutes=durationMinutes(f,'length');
    if(minutes<30||minutes>960) throw new Error('Növbə müddəti 30 dəqiqə ilə 16 saat arasında olmalıdır.');
    await rpc('vo_schedule_admin',{s,tpl:{name:value(f,'name'),kind:value(f,'kind'),minutes}});
    flash('Şirkət şablonu saxlanıldı');
  });
}
async function scheduleRule(id,scope){
  const {rules}=await scheduleAdmin();
  const rule=rules.find(r=>r.id===id);
  if(!rule) throw new Error('Qrafik tapılmadı');
  return scheduleEditor({rule,scope});
}
function shiftReview(id,correct){
  const s=state.store.id, shift=state.shifts.find(x=>String(x.id)===id);
  if(!shift) return;
  const ends=shift.ended||Date.parse(shift.started)+8*3600000;
  editor(correct?'Plan saatını düzəlt':'Plansız girişi təsdiqlə',
    (correct?`<div class="pair">${input('Plan başlanğıcı · Bakı','start',shiftLocal(shift.started),'text','required data-local-date')}${input('Plan bitişi · Bakı','end',shiftLocal(ends),'text','required data-local-date')}</div>`:'')+input('Qeyd','note'),async f=>{
    await rpc('vo_schedule_review',{s,shift_key:id,decision:correct?'corrected':'approved',memo:value(f,'note'),
      begins:correct?shiftDate(f,'start'):null,finishes:correct?shiftDate(f,'end'):null});
    await refresh();flash('Qərar saxlanıldı');
  });
}
function scheduleHistory(items){
  return items.map(item=>{
    const times=row=>{
      if(!row) return '';
      if(row.expected_start) return `${stamp(row.expected_start)} – ${stamp(row.expected_end)}`;
      if(row.first_day) return `${shiftCycles[row.cycle]} · ${row.first_day} · ${row.starts.slice(0,5)} · ${durationText(row.minutes)}${row.last_day?' · son gün '+row.last_day:''}`;
      return row.vo_schedule?.review==='approved'?'Plansız giriş təsdiqlənib':'—';
    };
    const before=times(item.previous), after=times(item.current);
    return `<p class="timeline">${stamp(item.happened)} · ${html(personName(item.actor))}<br><small>${html(before&&before!==after?before+' → '+after:after)}${item.current?.vo_schedule?.review_note?' · '+html(item.current.vo_schedule.review_note):''}</small></p>`;
  }).join('');
}
function orderedShifts() {
  const group=shift=>shift.started&&!shift.ended?0:!shift.started?1:2;
  const start=shift=>Date.parse(shift.started||shift.expected_start)||0;
  return state.shifts.filter(shift=>!shift.vo_consumed).sort((a,b)=>group(a)-group(b)||(group(a)===1?start(a)-start(b):start(b)-start(a))||String(a.id).localeCompare(String(b.id)));
}
function shiftsPage() {
  const active=openShift();
  return heading('Növbə və fasilə','Giriş, çıxış və fasilə qeydləri.',manage()?action('shift-plan','Növbə planlaşdır')+action('schedule-settings','Növbə qaydaları'):'')+
    (own()?`<section class="card stack"><h2>Mənim növbəm</h2>
    <p>${active?active.paused?'Fasilədəsən · '+stamp(active.paused):'İşdəsən · '+stamp(active.started):'Aktiv növbə yoxdur'}</p>
    <div class="row shift-actions${active&&!active.paused?' shift-actions-three':''}">${active ? action('shift',active.paused?'İşə qayıtdım':'Fasiləyə çıxıram',active.paused?'resume':'pause')+action('shift','Növbəni bitir','out') : action('shift','İşə başladım','in','primary')}
    ${active && !active.paused ? action('location',gpsWatch==null?'Konumu paylaş':'Konumu dayandır') : ''}</div>
    <small data-gps-status>${html(gpsStatus||(active?.paused?'Fasilədə paylaşım dayandırılıb.':active?'Cihaz icazəsi üçün Konumu paylaş düyməsinə toxun.':'Məkan paylaşımı növbə ilə başlayır.'))}</small></section>`:'')+
    `<section class="card stack"><h2>Növbələr</h2><div class="table shift-list"><table><thead><tr><th>İşçi</th><th>Plan</th><th>Giriş</th><th>Çıxış</th></tr></thead>
    <tbody>${orderedShifts().map(s=>`<tr><td>${action('shift-detail',html(personName(s.uid)),s.id,'ghost')} ${shiftStatus(s).map(status=>`<small class="shift-state">${status}</small>`).join(' ')}</td><td data-short="Plan">${s.expected_start?stamp(s.expected_start)+' – '+stamp(s.expected_end):'—'}</td><td data-short="Giriş">${stamp(s.started)}</td><td data-short="Çıxış">${stamp(s.ended)}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function shiftEditor(act) {
  const title=audit[act];
  editor(title,input('Qeyd və səbəb','note'),async f=>{
    if(act==='in') await rpc('vo_schedule_clock_in',{s:state.store.id,n:value(f,'note')});
    else await rpc('vo_shift',{s:state.store.id,act,n:value(f,'note')});
    if(act==='pause'||act==='out') stopLocation(false);
    await refresh();
    if(['in','resume'].includes(act)&&gpsWatch==null&&navigator.geolocation&&openShift()&&!openShift().paused) startLocation();
    flash(title);
  },'Təsdiqlə');
}
async function shiftDetail(id) {
  const shift=state.shifts.find(x=>String(x.id)===id);
  if(!shift) return;
  const [events,changes]=await Promise.all([
    rows(db.from('vo_shift_events').select('*').eq('shift',id).order('id')),
    manage()?rpc('vo_schedule_history',{s:state.store.id,shift_key:id}):[],
  ]);
  const meta=shift.vo_schedule||{}, policy=meta.policy||shiftDefaults;
  const duration=(Date.parse(shift.expected_end)-Date.parse(shift.expected_start))/60000;
  const breakInfo=policy.break_minutes&&duration>=policy.break_after?` · ${policy.break_minutes} dəq ${policy.paid?'ödənişli':'ödənişsiz'} fasilə`:'';
  const buttons=manage()?(meta.review==='pending'?action('shift-approve','Təsdiqlə',id,'primary')+action('shift-correct','Plan vaxtını düzəlt',id):
    shift.expected_start?action('shift-change','Plan saatını dəyiş',id):''):'';
  dialog('Növbə tarixçəsi',`<p>${shiftStatus(shift).join(' · ')}${meta.kind?' · '+(meta.kind==='night'?'Gecə':'Gündüz'):''}${breakInfo}</p>
    ${buttons?`<div class="row">${buttons}</div>`:''}
    ${events.map(item=>`<p class="timeline">${audit[item.action]||html(item.action)} · ${stamp(item.happened)}${item.note?' · '+html(item.note):''}</p>`).join('')||'<p>Qeyd yoxdur.</p>'}
    ${changes.length?'<h3>Plan dəyişiklikləri</h3>'+scheduleHistory(changes):''}`);
}
let gpsStatus='',gpsSession,gpsSample,gpsUpload,gpsFlushTimer;
let planWakeLock, wakeLockPending;
async function syncPlanWakeLock() {
  const needed=()=>gpsWatch!=null&&state.page==='plan'&&!document.hidden;
  if(!needed()){
    const lock=planWakeLock;
    planWakeLock=null;
    await lock?.release().catch(()=>{});
    return;
  }
  if(!navigator.wakeLock||planWakeLock||wakeLockPending) return;
  wakeLockPending=true;
  try {
    const lock=await navigator.wakeLock.request('screen');
    if(!needed()) {await lock.release();return;}
    planWakeLock=lock;
    lock.addEventListener('release',()=>{if(planWakeLock===lock) planWakeLock=null;},{once:true});
  } catch {
    // The device can decline to keep the screen on.
  } finally {wakeLockPending=false;}
}
const locationChoice=()=>`vo-location:${state.user?.id}:${state.store?.id}`;
function updateGpsStatus(message) {
  gpsStatus=message;
  const label=el('[data-gps-status]',root);
  if(label) label.textContent=message;
}
async function resumeLocation() {
  if(!state.user||!state.store||document.hidden||gpsWatch!=null||!openShift()||openShift().paused||!navigator.geolocation) return;
  const choice=locationChoice();
  const preference=sessionStorage.getItem(choice);
  if(preference==='off') return;
  let granted=preference==='on';
  if(!granted&&navigator.permissions) {
    try { granted=(await navigator.permissions.query({name:'geolocation'})).state==='granted'; } catch {}
  }
  if(granted&&choice===locationChoice()&&sessionStorage.getItem(choice)!=='off'&&
     !document.hidden&&gpsWatch==null&&openShift()&&!openShift().paused) startLocation();
}
function startLocation() {
  if(!openShift() || openShift().paused || !navigator.geolocation) throw new Error('Məkan üçün aktiv növbə və cihaz icazəsi tələb olunur');
  if(gpsWatch!=null) return;
  const store=state.store.id, uid=state.user.id;
  const watch=Symbol();
  gpsSession=watch;
  sessionStorage.setItem(locationChoice(),'on');
  gpsSent=0;
  updateGpsStatus('İlk məkan siqnalı gözlənilir');
  const options={enableHighAccuracy:true,maximumAge:0,timeout:10000};
  let samplePending=false, latestPosition=null;
  const rejected=error=>{
    if(gpsSession!==watch||document.hidden) return;
    if(error.code===1) {
      stopLocation(false);
      sessionStorage.setItem(locationChoice(),'off');
      gpsStatus='Məkan icazəsi bağlıdır. Sayt ayarlarından icazəni aç və yenidən paylaş.';
      render();
    } else if(!gpsSent||Date.now()-gpsSent>12000) updateGpsStatus('Telefon yeni məkan siqnalı axtarır…');
  };
  const sendLatest=async()=>{
    if(gpsSession!==watch||document.hidden||gpsUpload||!latestPosition||state.store?.id!==store) return;
    const wait=1800-(Date.now()-gpsSent);
    if(wait>0) {
      clearTimeout(gpsFlushTimer);
      gpsFlushTimer=setTimeout(sendLatest,wait);
      return;
    }
    const location=latestPosition;
    latestPosition=null;
    if(Date.now()-location.timestamp>15000) return;
    const {latitude,longitude,accuracy}=location.coords;
    if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<0) return;
    gpsSent=Date.now();
    const request=rpc('vo_location',{s:store,lat:latitude,lng:longitude,acc:accuracy});
    gpsUpload=request;
    try {
      await request;
      if(gpsSession!==watch||state.store?.id!==store) return;
      const old=state.presence.find(p=>p.uid===uid);
      const record={...old,store,uid,latitude,longitude,accuracy,received:new Date().toISOString()};
      const synced=old?.latitude===latitude&&old.longitude===longitude&&old.accuracy===accuracy&&
        Math.abs(Date.parse(old.received)-Date.parse(record.received))<2000;
      if(!synced) acceptPresence(record);
      updateGpsStatus(positionStatus(synced?old:record));
      if(state.page==='plan') refreshPlanPins();
    } catch(error) {
      if(gpsSession===watch) updateGpsStatus(`Məkan göndərilmədi · ${error.message||'bağlantı yoxlanılır'}`);
    } finally {
      if(gpsUpload===request) gpsUpload=null;
      if(gpsSession===watch) sendLatest();
      else gpsSample?.();
    }
  };
  const publish=location=>{
    if(gpsSession!==watch||document.hidden) return;
    if(!latestPosition||location.timestamp>=latestPosition.timestamp) latestPosition=location;
    sendLatest();
  };
  gpsSample=()=>{
    if(samplePending||document.hidden||gpsSession!==watch) return;
    samplePending=true;
    navigator.geolocation.getCurrentPosition(position=>{
      samplePending=false;
      publish(position);
    },error=>{samplePending=false;rejected(error);},options);
  };
  gpsWatch=navigator.geolocation.watchPosition(publish,rejected,options);
  gpsSample();
  gpsTimer=setInterval(()=>{
    if(Date.now()-gpsSent>=4000) gpsSample?.();
  },4500);
  render();
}
async function stopLocation(clear=true) {
  if(gpsWatch!=null) navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch=null;gpsStatus='';gpsSession=null;gpsSample=null;
  clearInterval(gpsTimer);
  clearTimeout(gpsFlushTimer);
  syncPlanWakeLock();
  if(clear&&state.store&&state.user){
    const store=state.store.id;
    sessionStorage.setItem(locationChoice(),'off');
    await gpsUpload?.catch(()=>{});
    if(state.store?.id===store&&gpsWatch==null) await rpc('vo_location',{s:store,lat:null,lng:null,acc:null});
  }
}
function xy(lat,lng) {
  const s=state.store;
  if(s.latitude==null||s.longitude==null||lat==null||lng==null) return null;
  const east=(lng-s.longitude)*111320*Math.cos(s.latitude*Math.PI/180);
  const north=(lat-s.latitude)*110540;
  return {x:50+100*east/s.width_m,y:50-100*north/s.depth_m};
}
function workingJob(uid) {
  return state.jobs.find(j=>j.assignee===uid&&j.status==='active')||
    state.jobs.find(j=>j.assignee===uid&&j.status==='assigned');
}
function onDuty(uid) {
  return state.shifts.some(shift=>shift.uid===uid&&shift.started&&!shift.ended&&!shift.paused);
}
const canAssign=uid=>Boolean(manage()&&own()&&uid!==state.user.id&&person(uid)?.enabled);
function walkable(point) {
  const outline=state.store.outline||outlines.rectangle;
  if(!pointInOutline(point,outline)) return false;
  // Leave space around the marker, using the plan's own scale.
  const plan=el('.live-plan',root);
  const px=plan?.clientWidth ? 1600/plan.clientWidth : 2;
  const py=plan?.clientHeight ? 1600/plan.clientHeight : 2;
  for(let i=0;i<outline.length;i++){
    const [x,y]=outline[i], [nx,ny]=outline[(i+1)%outline.length];
    const ax=(point.x-x)/px,ay=(point.y-y)/py,dx=(nx-x)/px,dy=(ny-y)/py;
    const t=Math.max(0,Math.min(1,(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
    if(Math.hypot(ax-t*dx,ay-t*dy)<1.15) return false;
  }
  return !state.zones.some(z=>z.kind!=='Giriş'&&point.x>=+z.x-px&&point.x<=+z.x+ +z.w+px&&
    point.y>=+z.y-py&&point.y<=+z.y+ +z.h+py);
}
function phoneFix(p) {
  const age=Date.now()-Date.parse(p?.received);
  if(!Number.isFinite(age)||age>30000||p.latitude==null||p.longitude==null) return {issue:'Yeni telefon siqnalı gözlənilir'};
  if(state.store.latitude==null||state.store.longitude==null) return {issue:'Filialın plan mərkəzi təyin edilməyib'};
  if(p.accuracy==null||p.accuracy>8) return {issue:`Zəif məkan siqnalı · ±${Math.round(p.accuracy??0)} m`};
  const point=xy(p.latitude,p.longitude);
  if(!pointInOutline(point,state.store.outline||outlines.rectangle)) return {issue:'Telefon siqnalı filialın planından kənardadır'};
  if(!walkable(point)) return {issue:'Telefon nöqtəsi zona və ya divara çox yaxındır'};
  return {point};
}
function positionStatus(p) {
  const fix=phoneFix(p);
  return fix.issue||`Canlı məkan paylaşılır · ±${Math.round(p.accuracy)} m`;
}
function qrPin(p,job) {
  const start=Date.parse(job.started);
  if(!p.scanned||p.zone!==job.zone||!Number.isFinite(start)||Date.parse(p.scanned)<start-2000) return null;
  const z=findZone(p.zone);
  if(!z) return null;
  const x=+z.x,y=+z.y,w=+z.w,h=+z.h;
  for(const gap of [3,5,7]){
    for(const offset of [.5,.25,.75]){
      const point=[{x:x+w*offset,y:y+h+gap},{x:x+w*offset,y:y-gap},
        {x:x+w+gap,y:y+h*offset},{x:x-gap,y:y+h*offset}].find(walkable);
      if(point) return point;
    }
  }
  return null;
}
function planDistance(a,b) {
  return Math.hypot((b.x-a.x)*state.store.width_m/100,(b.y-a.y)*state.store.depth_m/100);
}
function clearPath(from,to) {
  const dx=to.x-from.x,dy=to.y-from.y;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*8));
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    if(!walkable({x:from.x+dx*t,y:from.y+dy*t})) return false;
  }
  return true;
}
function movePin(old,fresh) {
  const target={x:parseFloat(old.style.left),y:parseFloat(old.style.top)};
  const to={x:parseFloat(fresh.style.left),y:parseFloat(fresh.style.top)};
  const live=fresh.classList.contains('live-pin');
  const hadPosition=!old.classList.contains('qr-pin');
  const moved=target.x!==to.x||target.y!==to.y;
  const track=old.classList.contains('pin-heading');
  old.className=fresh.className;
  if(track&&live&&!moved) old.classList.add('pin-heading');
  old.setAttribute('aria-label',fresh.getAttribute('aria-label'));
  old.title=fresh.title;
  if(!moved) return;

  const layer=old.parentElement;
  const displayed=getComputedStyle(old);
  const from=old.isConnected&&layer?.clientWidth&&layer.clientHeight?
    {x:parseFloat(displayed.left)*100/layer.clientWidth,y:parseFloat(displayed.top)*100/layer.clientHeight}:target;
  old.getAnimations().forEach(animation=>animation.cancel());
  old.style.cssText=fresh.style.cssText;
  if(!hadPosition||!live||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const distance=planDistance(from,to);
  if(!clearPath(from,to)||distance>8){
    old.animate([{opacity:0},{opacity:1}],{duration:420});
    return;
  }
  const angle=Math.atan2((to.y-from.y)*state.store.depth_m,(to.x-from.x)*state.store.width_m)*180/Math.PI;
  old.style.setProperty('--heading',`${angle}deg`);
  old.classList.add('pin-heading');
  old.animate([{left:from.x+'%',top:from.y+'%'},{left:to.x+'%',top:to.y+'%'}],
    {duration:Math.min(1700,Math.max(450,distance*470)),easing:'ease-out'});
}
const planTracks=new Map();
function trackPhone(uid,record,raw) {
  const key=state.store.id+'/'+uid;
  const last=planTracks.get(key);
  // Explicitly stopped sharing clears the former phone point. QR remains separate.
  if(record?.latitude==null||record?.longitude==null){
    planTracks.delete(key);
    return {};
  }
  const sampled=Date.parse(record.received);
  if(!last){
    if(raw) planTracks.set(key,{point:raw,time:sampled});
    return {point:raw};
  }
  const stillUsable=walkable(last.point)&&Date.now()-last.time<120000;
  if(!raw||sampled<=last.time) return stillUsable?{point:last.point,stale:!raw}:{point:raw,hadPhone:true};
  if(!stillUsable){
    planTracks.set(key,{point:raw,time:sampled});
    return {point:raw};
  }
  const distance=planDistance(last.point,raw);
  if(distance>8||!clearPath(last.point,raw)){
    const candidate=last.candidate;
    if(!candidate||sampled<=candidate.time||planDistance(candidate.point,raw)>3){
      if(!candidate||sampled>candidate.time) last.candidate={point:raw,time:sampled};
      return {point:last.point,stale:true};
    }
  }
  const point=distance<.45?last.point:raw;
  planTracks.set(key,{point,time:sampled});
  return {point};
}
function pointInOutline(point,points) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [x,y]=points[i], [px,py]=points[j];
    if((y>point.y)!==(py>point.y)&&point.x<(px-x)*(point.y-y)/(py-y)+x) inside=!inside;
  }
  return inside;
}
const outlines={
  rectangle:[[0,0],[100,0],[100,100],[0,100]],
  triangle:[[50,0],[100,100],[0,100]],
  trapezoid:[[22,0],[78,0],[100,100],[0,100]],
  parallelogram:[[24,0],[100,0],[76,100],[0,100]]
};
const outlineSVG=points=>`<svg class="outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon vector-effect="non-scaling-stroke" points="${points.map(point=>point.map(Number).join(',')).join(' ')}"/></svg>`;
function planPage() {
  const jobs=visibleJobs(), s=state.store;
  const points=s.outline||outlines.rectangle;
  const free=state.people.filter(p=>p.enabled&&onDuty(p.uid)&&!workingJob(p.uid));
  const area=Math.abs(points.reduce((sum,[x,y],i)=>{
    const [nx,ny]=points[(i+1)%points.length];
    return sum+x*ny-y*nx;
  },0))*s.width_m*s.depth_m/20000;
  return heading('Mağaza planı',`${s.width_m} × ${s.depth_m} m · ${area.toLocaleString('az-AZ',{maximumFractionDigits:1})} m²`,
     `<span class="plan-actions">${manage()?action('zone-edit','Zona əlavə et','','primary')+action('outline','Kontur'):''}${own()&&openShift()&&!openShift().paused?action('location',gpsWatch==null?'Konumu paylaş':'Konumu bağla'):''}</span>`)+
    (free.length?`<section class="plan-available" aria-label="Tapşırığı olmayan işçilər">${free.map(p=>`<button type="button" data-action="presence" data-id="${html(p.uid)}" aria-label="${html(p.name)}" title="${html(p.name)}"><span data-avatar="${html(p.uid)}">${glyph('user')}</span></button>`).join('')}</section>`:'')+
    `<section class="card stack plan-card"><div class="legend">${Object.keys(labels).map(badge).join('')}</div>
    <div class="plan live-plan" style="aspect-ratio:${s.width_m/s.depth_m};--mesh-x:${100/s.width_m}%;--mesh-y:${100/s.depth_m}%">
    ${mediaPath(s.plan_image)?`<img class="plan-bg" data-plan-image="${html(s.plan_image)}" alt="">`:''}
    ${outlineSVG(points)}
    ${state.zones.map(z=>{
      const list=jobs.filter(j=>j.zone===z.id);
      const current=['late','active','review','assigned','complete'].find(status=>list.some(j=>statusOf(j)===status));
      const tall=z.h*s.depth_m>z.w*s.width_m;
      return `<div class="zone ${tall?'zone-tall':''}" data-status="${current||''}" style="left:${z.x}%;top:${z.y}%;width:${z.w}%;height:${z.h}%">${action('zone',`<span>${html(z.name)}</span>`,z.id,'zone-name')}</div>`;
    }).join('')}
    <div class="pin-layer" data-store="${s.id}"></div></div>
    <small>Bir xana ≈ 1 m. Rəngli halqa · canlı. Solğun avatar · son məkan. Boz halqa · son QR.</small>
    <div class="compact-chips">${state.zones.map(z=>action('zone',html(z.name),z.id)).join('')}</div></section>`+
    (manage()?`<section class="card stack"><h2>Komandanın konumu</h2><div class="compact-chips">${state.presence.map(p=>action('presence',html(personName(p.uid)),p.uid)).join('')||'<small>Məkan qeydi yoxdur.</small>'}</div></section>`:'');
}
function refreshPlanPins(previous) {
  const layer=el('.pin-layer',root);
  if(!layer) return;
  const origin=previous?.dataset.store===layer.dataset.store?previous:layer;
  const oldPins=new Map([...origin.children].map(pin=>[pin.dataset.id,pin]));
  updatePlanPins(layer,oldPins);
  fillAvatars(layer);
}
function updatePlanPins(layer,oldPins) {
  const pins=[];
  for(const account of state.people){
    const uid=account.uid,job=workingJob(uid);
    if(!job||!onDuty(uid)||!account.enabled){planTracks.delete(state.store.id+'/'+uid);continue;}
    const p=state.presence.find(record=>record.uid===uid);
    const fix=phoneFix(p), track=trackPhone(uid,p,fix.point);
    const point=track.point||(!track.hadPhone&&p&&qrPin(p,job));
    if(!point) continue;
    const kind=track.stale?'stale':track.point?'live':'qr';
    const label={stale:'son məlum məkan',live:'təxmini canlı məkan',qr:'son QR'}[kind];
    pins.push(`<button type="button" class="pin ${kind}-pin" data-action="presence" data-id="${html(uid)}" title="${html(account.name)}" aria-label="${html(account.name)} · ${label}" style="left:${point.x}%;top:${point.y}%"><span data-avatar="${html(uid)}">${glyph('user')}</span></button>`);
  }
  const next=document.createElement('template');
  next.innerHTML=pins.join('');
  for(const fresh of next.content.children){
    const old=oldPins.get(fresh.dataset.id);
    if(!old) {layer.append(fresh.cloneNode(true));continue;}
    oldPins.delete(fresh.dataset.id);
    movePin(old,fresh);
    if(old.parentElement!==layer) layer.append(old);
  }
  for(const old of oldPins.values()) old.remove();

}
function outlineEditor() {
  let points=(state.store.outline||outlines.rectangle).map(point=>[...point]);
  const defaults={rectangle:'Dördbucaqlı',triangle:'Üçbucaq',trapezoid:'Trapesiya',parallelogram:'Paraleqram',custom:'Sərbəst'};
  editor('Mağaza konturu',select('Forma','shape',options(Object.entries(defaults).map(([id,name])=>({id,name})),'id','name',state.store.outline?'custom':'rectangle'))+
    '<small>Sərbəst formada küncləri sıra ilə seç. İti, kor və girintili bucaqlar əlavə etmək olar.</small><div class="pair"><button type="button" id="undo-outline">Geri al</button><button type="button" id="reset-outline">Təmizlə</button></div><div class="plan editor-plan" id="outline-draw"></div>',async ()=>{
    if(points.length<3) throw new Error('Ən azı 3 künc seç');
    await rpc('vo_outline_save',{s:state.store.id,points});
    await loadStores();await refresh();
  });
  const form=el('#edit',modal), viewport=el('#outline-draw',modal);
  const undo=el('#undo-outline',modal);
  const ratio=state.store.width_m/state.store.depth_m;
  viewport.style.aspectRatio=String(ratio);
  viewport.style.maxWidth=(340*ratio)+'px';
  const draw=()=>{undo.disabled=form.elements.shape.value!=='custom'||!points.length;viewport.innerHTML=outlineSVG(points)+points.map(([x,y])=>`<i class="outline-dot" style="left:${x}%;top:${y}%"></i>`).join('');};
  form.elements.shape.onchange=()=>{points=(outlines[form.elements.shape.value]||[]).map(point=>[...point]);draw();};
  el('#reset-outline',modal).onclick=()=>{form.elements.shape.value='custom';points=[];draw();};
  undo.onclick=()=>{if(!undo.disabled){points.pop();draw();}};
  form.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&!event.target.matches('input,textarea,[contenteditable]')&&!undo.disabled){
      event.preventDefault();undo.click();
    }
  });
  viewport.onclick=event=>{
    if(form.elements.shape.value!=='custom'||points.length>=20) return;
    const b=viewport.getBoundingClientRect(), clamp=n=>Math.round(Math.min(100,Math.max(0,n))*10)/10;
    points.push([clamp((event.clientX-b.left)*100/b.width),clamp((event.clientY-b.top)*100/b.height)]);draw();
  };
  draw();
}
const signedMedia=new Map();
function signedImage(bucket,path) {
  const key=bucket+'/'+path;
  if(!signedMedia.has(key)){
    signedMedia.set(key,db.storage.from(bucket).createSignedUrl(path,3600).then(({data})=>{
      if(!data?.signedUrl) signedMedia.delete(key);
      return data?.signedUrl;
    },()=>{signedMedia.delete(key);}));
  }
  return signedMedia.get(key);
}
function loadPrivateImage(img,bucket,path) {
  if(img.hasAttribute('src')||img.dataset.loading) return;
  img.dataset.loading='true';
  const key=bucket+'/'+path;
  let retried=false;
  img.onerror=()=>{
    if(retried||!img.isConnected) return;
    retried=true;
    signedMedia.delete(key);
    signedImage(bucket,path).then(src=>{if(src&&img.isConnected) img.src=src;});
  };
  signedImage(bucket,path).then(src=>{
    delete img.dataset.loading;
    if(src&&img.isConnected) img.src=src;
  });
}
function fillAvatars(container,previous=new Map()) {
  if(!container) return;
  for(const marker of container.querySelectorAll('[data-avatar]')){
    const account=person(marker.dataset.avatar), path=mediaPath(account?.avatar);
    let img=marker.querySelector('img');
    if(img&&img.dataset.path!==path) {img.remove();img=null;}
    if(!path) continue;
    if(!img){
      img=previous.get(path)||new Image();
      previous.delete(path);
      img.className='avatar';
      img.dataset.path=path;
      img.alt='';
      marker.append(img);
    }
    loadPrivateImage(img,'vo-avatars',path);
  }
}
function presence(uid) {
  const p=state.presence.find(item=>item.uid===uid);
  const account=person(uid);
  if(!account) return;
  const job=workingJob(uid);
  const age=p?.received?Math.max(0,Math.round((Date.now()-Date.parse(p.received))/1000)):null;
  const issue=phoneFix(p).issue;
  dialog(account.name,`<p><span data-avatar="${uid}"></span> ${html(account.title||roles[account.role])}</p>
    <p>Cari iş · ${job?html(job.title)+' · '+timer(job):'—'}</p><p>Təyin olunmuş zona · ${html(findZone(job?.zone)?.name||'—')}</p>
    <p>Son QR təsdiqi · ${html(findZone(p?.zone)?.name||'—')} · ${stamp(p?.scanned)}</p>
    <p>Telefon konumu · ${age===null?'Telefon məkanı paylaşılmayıb və ya siqnal gəlməyib':`${age} saniyə əvvəl · ±${Math.round(p.accuracy)} m`}</p>
    ${canAssign(uid)&&!job?action('new', 'Tapşırıq təyin et', uid, 'primary'):''}
    ${issue?`<small>${html(issue)}</small>`:''}`);
  fillAvatars(modal);
}
function zoneEditor(id) {
  const z=findZone(id);
  const {width_m:width,depth_m:depth}=state.store;
  const dims=[['Soldan','x',z?.x??0,width],['Yuxarıdan','y',z?.y??0,depth],['En','w',z?.w??25,width],['Dərinlik','h',z?.h??25,depth]];
  const leads=state.people.filter(p=>p.enabled&&p.role!=='worker');
  editor(z?'Zona parametrləri':'Yeni zona',
    input('Zona adı','name',z?.name,'text','required')+
    input('Şöbə','department',z?.department,'text','required list="departments"')+
    `<datalist id="departments">${departments.map(name=>`<option value="${name}"></option>`).join('')}</datalist>`+
    select('Element','kind',options(kinds.map(name=>({name})),'name','name',z?.kind))+
    select('Şöbə məsulu','lead','<option value="">Seçilməyib</option>'+options(leads,'uid','name',z?.lead))+
    `<div class="stack"><small>Planda düzbucaqlı çək və ya aşağıdakı ölçüləri daxil et.</small>
    <div id="zone-draw" class="plan editor-plan" style="aspect-ratio:${state.store.width_m/state.store.depth_m};max-width:${340*state.store.width_m/state.store.depth_m}px;--mesh-x:${100/state.store.width_m}%;--mesh-y:${100/state.store.depth_m}%">
    ${mediaPath(state.store.plan_image)?`<img class="plan-bg" data-plan-image="${html(state.store.plan_image)}" alt="">`:''}
    ${state.zones.filter(item=>item.id!==z?.id).map(item=>`<div class="zone reference-zone" style="left:${item.x}%;top:${item.y}%;width:${item.w}%;height:${item.h}%">${html(item.name)}</div>`).join('')}
    <div class="zone drawn-zone" id="drawn-zone"></div></div></div>`+
    `<div class="pair">${dims.map(([label,key,v,span])=>input(label+' (m)',key,Number((v*span/100).toFixed(3)),'number',`min="0" max="${span}" step="any" required`)).join('')}</div><small>1 xana = 1 × 1 m · 50 sm üçün 0,50 m yaz.</small>`,
    async f=>{
      const [x,y,w,h]=dims.map(([,key,,span])=>number(f,key)*100/span);
      if(w<=0||h<=0||x+w>100.000001||y+h>100.000001) throw new Error('Zona planın sərhədini aşır və ya ölçü sıfırdır');
      const zone=await rpc('vo_zone_save',{s:state.store.id,i:id||null,n:value(f,'name'),d:value(f,'department'),k:value(f,'kind'),px:x,py:y,pw:Math.min(w,100-x),ph:Math.min(h,100-y),l:nullable(f,'lead')});
      await refresh();
      await zoneCode(zone);
      return false;
    });
  wireZoneDrawing();
}
function mediaPath(path) {
  return typeof path==='string' && path.trim() && !/^(null|undefined)$/i.test(path.trim()) ? path.trim() : null;
}
function fillPlanImage(container) {
  const image=el('[data-plan-image]',container);
  if(image) loadPrivateImage(image,'vo-plans',image.dataset.planImage);
}
function wireZoneDrawing() {
  fillPlanImage(modal);
  const drawing=el('#zone-draw',modal), zone=el('#drawn-zone',modal), form=el('#edit',modal);
  const fields=['x','y','w','h'];
  const spans=[state.store.width_m,state.store.depth_m,state.store.width_m,state.store.depth_m];
  const percent=(key,index)=>Number(form.elements[key].value)*100/spans[index];
  const sync=()=>{
    [zone.style.left,zone.style.top,zone.style.width,zone.style.height]=fields.map((key,index)=>percent(key,index)+'%');
  };
  const point=event=>{
    const bounds=drawing.getBoundingClientRect();
    const cap=n=>Math.round(Math.max(0,Math.min(100,n))*10)/10;
    return [cap(100*(event.clientX-bounds.left)/bounds.width),cap(100*(event.clientY-bounds.top)/bounds.height)];
  };
  let from, moving;
  drawing.addEventListener('pointerdown',event=>{
    if(event.button!==0) return;
    from=point(event);
    const [x,y,w,h]=fields.map(percent);
    moving=from[0]>=x&&from[0]<=x+w&&from[1]>=y&&from[1]<=y+h?[x,y,w,h]:null;
    drawing.setPointerCapture(event.pointerId);
  });
  drawing.addEventListener('pointermove',event=>{
    if(!from) return;
    const to=point(event);
    const coords=moving?[Math.max(0,Math.min(100-moving[2],moving[0]+to[0]-from[0])),Math.max(0,Math.min(100-moving[3],moving[1]+to[1]-from[1])),moving[2],moving[3]]:
      [Math.min(from[0],to[0]),Math.min(from[1],to[1]),Math.abs(from[0]-to[0]),Math.abs(from[1]-to[1])];
    if(coords[2]<=0||coords[3]<=0) return;
    fields.forEach((key,index)=>form.elements[key].value=(coords[index]*spans[index]/100).toFixed(3));
    sync();
  });
  for(const name of ['pointerup','pointercancel']) drawing.addEventListener(name,()=>{from=null;});
  fields.forEach(key=>form.elements[key].addEventListener('input',sync));
  sync();
}
function zoneDetail(id) {
  const z=findZone(id);
  if(!z) return;
  dialog(z.name,`<p class="muted">${html(z.department)} · ${html(z.kind)} · ${html(personName(z.lead))}</p>
    ${manage()?`<div class="row">${action('zone-code','QR çap et',id,'primary')}${action('zone-edit','Düzəliş',id)}${action('zone-delete','Sil',id,'danger')}</div>`:''}
    ${jobTable(visibleJobs().filter(j=>j.zone===id))}`);
}
async function zoneCode(id,rotate=false) {
  const z=findZone(id);
  const code=await rpc('vo_code',{s:state.store.id,z:id,rotate});
  const src=await QRCode.toDataURL(code,{width:512,margin:5,errorCorrectionLevel:'H'});
  dialog('Zona QR kodu',`<h2>${html(state.store.name)} · ${html(z.name)}</h2><p>${html(z.department)}</p>
    <img class="qr" src="${src}" alt="${html(z.name)} QR kodu">
    <div class="row no-print">${action('print','Çap et','','primary')}<a download="vitrinops-${id}.png" href="${src}">PNG yüklə</a>${action('rotate','Kodu yenilə',id,'danger')}</div>`);
}

const noticeColors={'Təsdiqləndi':'approved','Vaxtı keçib':'overdue','Yeni tapşırıq':'assigned'};
function noticeMessage(message) {
  const separator=message.indexOf(':');
  const prefix=message.slice(0,separator);
  if(separator<0||!Object.hasOwn(noticeColors,prefix)) return html(message);
  return `<span class="notice-${noticeColors[prefix]}">${html(prefix)}</span>${html(message.slice(separator))}`;
}
function notifications() {
  dialog('Bildirişlər',`<div class="notice-toolbar">${action('sound',localStorage.getItem('vo-sound')==='on'?'Səsi bağla':'Səsi aç')}${action('seen','Hamısını oxundu et')}</div>
    <div class="stack scroll">${state.notifications.map(n=>`<section class="card notice-row ${n.seen?'':'notification'}"><div><p>${noticeMessage(n.message??'')}</p><small>${stamp(n.created)}</small></div>${n.job?action('job','Bax',n.job):''}</section>`).join('')||'<p>Bildiriş yoxdur.</p>'}</div>`);
}
function profile() {
  const p=own();
  dialog('Profil',`<p><span data-avatar="${p?.uid||''}"></span> <strong>${html(p?.name||state.user.email)}</strong></p>
    <p class="muted">${html(p?.title||roles[state.role]||roles.admin)}${p?.phone?' · +'+html(p.phone):''}</p>
    <div class="profile-buttons">${p?action('avatar','Profil şəklini dəyiş'):''}${action('password','Şifrəni dəyiş')}${action('theme',document.documentElement.dataset.theme==='dark'?'Açıq rejim':'Tünd rejim')}${action('sound','Bildiriş səsi')}${action('notify-permission','Bildiriş icazəsi')}${p?action('location-permission','Məkan icazəsi'):''}</div>
    <div class="profile-buttons">${state.admin||manage()||state.stores.length>1?action('nav','Mağazalar','stores'):''}${manage()?action('nav','Komanda','staff'):''}${action('logout','Hesabdan çıx','','danger')}</div>`);
  fillAvatars(modal);
}
async function removeMedia({bucket,path}) {
  errorOf(await db.storage.from(bucket).remove([path]));
}
async function cleanRetiredMedia(store,avatars) {
  try {
    const files=await rpc('vo_media_pending',{s:store,avatars});
    const results=await Promise.allSettled(files.map(removeMedia));
    return results.every(result=>result.status==='fulfilled');
  } catch {
    return false;
  }
}
function avatarEditor() {
  editor('Profil şəkli',imagePicker('Profil şəkli seç','avatar',true),async f=>{
    const s=state.store.id;
    const path=await upload('vo-avatars',`${s}/${state.user.id}/${crypto.randomUUID()}.jpg`,f.get('avatar'),320,140000);
    try {
      await rpc('vo_avatar',{s,p:path});
    } catch(error) {
      await Promise.allSettled([removeMedia({bucket:'vo-avatars',path})]);
      throw error;
    }
    const cleaned=await cleanRetiredMedia(s,true);
    await refresh();
    flash(cleaned?'Profil şəkli yeniləndi':'Profil şəkli yeniləndi. Köhnə faylın təmizlənməsi növbəti saxlamada təkrarlanacaq.');
  });
}
function changeJob(job,act) {
  if(!job) throw new Error('Tapşırıq tapılmadı');
  if(act==='handover') {
    const candidates=state.people.filter(p=>p.enabled&&![job.assignee,job.reviewer].includes(p.uid));
    editor('İşi təhvil ver',select('Yeni icraçı','assignee',options(candidates,'uid','name'),'required')+note('note','Təhvil səbəbi və qalan iş'),
      f=>step(job,act,{target:value(f,'assignee'),n:value(f,'note')}),'Təhvili təsdiqlə');
  } else if(act==='approve') {
    editor('Nəticəni təsdiqlə',`<p>${html(job.title)}</p>`+select('İş keyfiyyəti','quality',options(quality,'id','name',3))+input('Yoxlama qeydi','note'),
      f=>step(job,act,{n:value(f,'note'),amount:number(f,'quality')}),'Təsdiqlə');
  } else if(act==='extension') {
    editor('Əlavə vaxt istə',input('Dəqiqə','amount',5,'number','min="1" max="120" required')+note('note','Səbəb'),
      f=>step(job,act,{n:value(f,'note'),amount:number(f,'amount')}),'Sorğunu göndər');
  } else if(['extend','deny'].includes(act)) {
    editor(act==='extend'?'Əlavə vaxtı təsdiqlə':'Əlavə vaxtı rədd et',note('note','Qərarın səbəbi'),f=>step(job,act,{n:value(f,'note')}),'Qərarı göndər');
  } else {
    const photos=[];
    editor(act==='finish'?'İşin nəticəsi':'Düzəlişə qaytar',note('note',act==='finish'?'Nəticə':'Düzəliş səbəbi')+(act==='finish'?select('Öz qiymətin','quality',options(quality,'id','name',3))+cameraFields():''),async f=>{
      if(act==='finish') {if(!photos.length) throw new Error('Nəticənin fotosunu çək');await scanner(job,'finish',value(f,'note'),number(f,'quality'),photos);return false;}
      await step(job,act,{n:value(f,'note')});
    },act==='finish'?'QR oxut və bitir':'Geri qaytar');
    if(act==='finish') prepareEvidenceCamera(photos);
  }
}
const handlers={
  close:()=>modal.close(),
  install:installApp,
  'dismiss-install':()=>{sessionStorage.setItem(installKey(),'1');renderInstall();},
  'notify-permission':requestNotifications,
  'location-permission':askLocation,
  'zoom-photo':src=>zoomPhoto(src,document.activeElement),
  nav:id=>{
    if(id==='new') return newJob();
    if(modal.open) modal.close();
    state.page=id; render();
  },
  filter:id=>{state.filter=id;render();},
  company:companyEditor,'store-edit':storeEditor,
  choose:async id=>{
    if(gpsWatch!=null) await stopLocation();
    state.page='overview'; state.notifications=[]; notificationStore=null;
    await loadStores(id); await refresh(); subscribe();
  },
  copy:async slug=>{
    const link=new URL('./',location.href);link.searchParams.set('store',slug);
    dialog('Mağaza giriş linki',`<p class="link"><a href="${html(link.href)}">${html(link.href)}</a></p>${action('copy-link','Linki kopyala',link.href,'primary')}`);
  },
  'copy-link':async link=>{await navigator.clipboard.writeText(link);flash('Link kopyalandı');},
  performance,
  'staff-add':()=>staffEditor(),'staff-edit':staffEditor,
  'staff-reset':uid=>editor('Müvəqqəti şifrə',input('Yeni müvəqqəti şifrə','password','','password','required minlength="12" maxlength="72"'),async f=>{
    await edge({action:'reset_staff',store:state.store.id,uid,password:f.get('password')});flash('Müvəqqəti şifrə təyin edildi');
  }),
  'zone-delete':id=>editor('Zonanı sil',`<p>${html(findZone(id)?.name)} · Zona və QR plan siyahısından silinəcək. Tapşırığı olan zona qorunur.</p>`,async ()=>{
    await rpc('vo_zone_delete',{s:state.store.id,z:id});await refresh();flash('Zona silindi');
  },'Zonanı sil'),
  outline:outlineEditor,
  'zone-edit':zoneEditor,zone:zoneDetail,'zone-code':id=>zoneCode(id),
  rotate:id=>editor('QR kodunu yenilə','<p>Köhnə çap kodu deaktiv olacaq. Yeni kodu çap edib zonaya yerləşdir.</p>',async ()=>{
    await zoneCode(id,true);return false;
  },'Yeni QR yarat'),
  print:()=>print(),presence,
  'shift-plan':()=>scheduleEditor(),shift:shiftEditor,'shift-detail':shiftDetail,
  'shift-change':id=>scheduleEditor({shift:state.shifts.find(x=>String(x.id)===id)}),
  'shift-approve':id=>shiftReview(id,false),'shift-correct':id=>shiftReview(id,true),
  'schedule-settings':scheduleSettings,'schedule-policy':schedulePolicy,'schedule-template':scheduleTemplate,
  'schedule-once':id=>scheduleRule(id,'one'),'schedule-future':id=>scheduleRule(id,'future'),
  'schedule-history':async id=>dialog('Qrafik tarixçəsi',scheduleHistory(await rpc('vo_schedule_history',{s:state.store.id,shift_key:id}))||'<p>Qeyd yoxdur.</p>'),
  location:async ()=>{if(gpsWatch==null) startLocation();else {await stopLocation();await refresh();}},
  new:uid=>{if(!uid||canAssign(uid)) return newJob(uid);},job:jobDetail,
  scan:id=>scanner(state.jobs.find(j=>j.id===id),'start'),
  finish:id=>changeJob(state.jobs.find(j=>j.id===id),'finish'),
  approve:id=>changeJob(state.jobs.find(j=>j.id===id),'approve'),
  return:id=>changeJob(state.jobs.find(j=>j.id===id),'return'),
  extension:id=>changeJob(state.jobs.find(j=>j.id===id),'extension'),
  extend:id=>changeJob(state.jobs.find(j=>j.id===id),'extend'),
  deny:id=>changeJob(state.jobs.find(j=>j.id===id),'deny'),
  accept:id=>step(state.jobs.find(j=>j.id===id),'accept'),
  handover:id=>changeJob(state.jobs.find(j=>j.id===id),'handover'),
  feedback:()=>feedback(),
  'feedback-rotate':()=>editor('Kassa linkini dəyiş','<p>Əvvəlki keçid deaktiv olacaq.</p>',async ()=>{await feedback(true);return false;},'Yeni link yarat'),
  profile,password:()=>passwordEditor(Boolean(state.user?.app_metadata.vo_temporary)),avatar:avatarEditor,
  theme:()=>{theme(document.documentElement.dataset.theme==='dark'?'light':'dark');if(state.role||state.admin) profile();},
  notifications,seen:async ()=>{if(state.store) await rpc('vo_seen',{s:state.store.id});await refresh();notifications();},
  sound:async button=>{await enableSound();const control=el('[data-action=sound]',modal);if(control) control.textContent=localStorage.getItem('vo-sound')==='on'?'Səsi bağla':'Səsi aç';},
  logout:async ()=>{
    if(gpsWatch!=null) await stopLocation().catch(()=>{});
    planTracks.clear();
    if(realtime) await db.removeChannel(realtime);
    realtime=null;
    revision++;
    signedMedia.clear();
    if(modal.open) modal.close();
    await db.auth.signOut({scope:'local'});
    await boot();
  },
};
document.addEventListener('pointerdown',()=>{
  if(localStorage.getItem('vo-sound')!=='on'||sound?.state==='running') return;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(Audio){sound ||= new Audio();sound.resume().catch(()=>{});}
},{passive:true});
document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-action]');
  if(!button || button.disabled) return;
  const handler=handlers[button.dataset.action];
  if(!handler) return;
  try { await handler(button.dataset.id); } catch(error) { fail(error); }
});
modal.addEventListener('close',stopScan);
document.addEventListener('visibilitychange',()=>{
  syncPlanWakeLock();
  if(document.hidden) stopScan();
  if(!document.hidden && state.user && !state.user.app_metadata.vo_temporary) {
    gpsSample?.();
    refresh().then(resumeLocation).catch(fail);
  }
});
window.addEventListener('online',()=>{if(state.user) refresh().catch(fail);});
setInterval(updateTimers,1000);
setInterval(async ()=>{
  if(state.page!=='plan'||document.hidden) return;
  await pollPlanPresence();
  if(state.page==='plan'&&!document.hidden) refreshPlanPins();
},5000);
if(standalone()){
  document.documentElement.classList.add('standalone');
  for(const type of ['gesturestart','gesturechange']) document.addEventListener(type,event=>event.preventDefault(),{passive:false});
  document.addEventListener('touchmove',event=>{
    if(event.touches.length>1) event.preventDefault();
  },{passive:false});
}
theme();
boot().catch(error=>{
  root.innerHTML='<main class="auth"><section class="card stack"><h1>VitrinOps</h1><p id="startup-error"></p><button id="retry">Yenidən yoxla</button></section></main>';
  el('#startup-error').textContent=error.message || 'Supabase bağlantısını yoxla';
  el('#retry').onclick=()=>location.reload();
});
if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>installBrand(state.store));
}
