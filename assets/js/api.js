const { createClient } = globalThis.supabase;

const project = 'https://apajpnmkjlisedpvlqkj.supabase.co';
const key = 'sb_publishable_SOlFhM1SWjnFu3D_eChjKw_KQucdd_m';
export const kiosk = new URLSearchParams(location.search).has('kiosk');
export const client = createClient(project, key, {
  auth: { persistSession: !kiosk, autoRefreshToken: !kiosk, detectSessionInUrl: false },
});
export const rpc = (name, values) => result(client.rpc(name, values));
export const read = (name, configure = query => query) =>
  result(configure(client.from(name).select('*')));
export const add = (name, payload) => result(client.from(name).insert(payload));
export async function result(request) {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}
export async function provision(values) {
  const { session } = await result(client.auth.getSession());
  const response = await fetch(project + '/functions/v1/provision-user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify(values),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Hesab yaradılmadı');
}

export async function signInKiosk(values) {
  const response=await fetch(project+'/functions/v1/kiosk-login',{
    method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',apikey:key},
    body:JSON.stringify(values),
  });
  const data=await response.json();
  if (!response.ok) throw new Error(response.status===429?'Çox cəhd edilib. Bir qədər sonra yenidən yoxlayın.':
    (data.message||'Ortaq cihazda giriş alınmadı.'));
  return result(client.auth.setSession({
    access_token:data.access_token, refresh_token:data.refresh_token,
  }));
}

export async function kioskFace(values, signal) {
  const request=new AbortController();
  const cancel=()=>request.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort',cancel,{once:true});
  let timedOut=false;
  const timeout=setTimeout(()=>{
    timedOut=true;
    cancel();
  },values.action==='finish'?25000:15000);
  try {
    const response=await fetch(project + '/functions/v1/kiosk-face', {
      method:'POST', cache:'no-store', signal:request.signal,
      headers:{'Content-Type':'application/json',apikey:key},
      body:JSON.stringify(values),
    });
    const data=await response.json().catch(()=>null);
    if (!response.ok || !data) {
      const error=new Error(data?.message || 'Üz yoxlaması baş tutmadı. Yenidən cəhd edin.');
      error.code=data?.code;
      error.details=data?.details;
      throw error;
    }
    if (values.action==='avatars') {
      const avatars={};
      for (const [id,address] of Object.entries(data.avatars||{})) {
        try {
          const url=new URL(address,project);
          if (url.pathname.startsWith('/storage/v1/object/sign/vo-avatars/') && url.searchParams.has('token')) {
            avatars[id]=new URL(url.pathname+url.search,project).href;
          }
        } catch { /* An invalid image URL leaves the worker's initials visible. */ }
      }
      return {avatars};
    }
    return data;
  } catch (error) {
    if (timedOut) throw new Error('Üz yoxlaması serverindən vaxtında cavab gəlmədi. Yenidən cəhd edin.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',cancel);
  }
}

async function scale(image, edge, quality) {
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, edge / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
}
export async function uploadProof(task, file) {
  if (!file || file.size === 0) return null;
  if (file.size > 25_000_000) throw new Error('25 MB-dan kiçik orijinal foto seçin.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('Bu şəkil formatı cihazda açıla bilmədi. JPEG seçin.'); });
    let jpeg = await scale(image, 1280, 0.8);
    if (!jpeg || jpeg.size > 450000) jpeg = await scale(image, 1000, 0.62);
    if (!jpeg || jpeg.size > 450000) jpeg = await scale(image, 720, 0.55);
    if (!jpeg || jpeg.size > 450000) throw new Error('Şəkli optimallaşdırmaq mümkün olmadı.');
    const attachment = await rpc('reserve_proof', { task });
    await result(client.storage.from('task-proofs').upload(attachment.object_path, jpeg, {
      contentType: 'image/jpeg', cacheControl: '0', upsert: false,
    }));
    return attachment.id;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadAvatar(file, userId) {
  if (!file?.size || file.size > 15_000_000) throw new Error('15 MB-dan kiçik şəkil seçin.');
  const source=URL.createObjectURL(file);
  const bucket=client.storage.from('vo-avatars');
  const path=userId+'/'+crypto.randomUUID()+'.jpg';
  try {
    const image=new Image();
    image.src=source;
    await image.decode().catch(()=>{throw new Error('Şəkil açıla bilmədi. JPEG və ya PNG seçin.');});
    const data=await scale(image,256,.8);
    if (!data || data.size>100000) throw new Error('Şəkil optimallaşdırılmadı.');
    await result(bucket.upload(path,data,{contentType:'image/jpeg',cacheControl:'3600'}));
    await rpc('set_profile_avatar',{path});
    return path;
  } finally { URL.revokeObjectURL(source); }
}

export async function prepareBranchLogo(file) {
  if (!file?.size) return null;
  if (file.size > 15_000_000) throw new Error('15 MB-dan kiçik logo seçin.');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode().catch(()=>{throw new Error('Logo açıla bilmədi. PNG və ya JPEG seçin.');});
    const jpeg=await scale(image,320,.78);
    if (!jpeg || jpeg.size>100000) throw new Error('Logo optimallaşdırılmadı.');
    return await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error('Logo oxunmadı.'));
      reader.readAsDataURL(jpeg);
    });
  } finally { URL.revokeObjectURL(url); }
}
