const endpoint = 'https://apajpnmkjlisedpvlqkj.supabase.co/functions/v1/face-camera-pilot';
const get = id => document.getElementById(id);
const video = get('camera');
const key = get('key');
const status = get('status');
const start = get('start');
const stop = get('stop');
const captureReference = get('reference');
const compare = get('compare');
const clear = get('clear');
const canvas = document.createElement('canvas');
let stream;
let reference;
let request;
let opening = false;

function sync() {
  const usable = Boolean(stream && video.readyState >= 2 && key.value.trim() && !request);
  start.disabled = opening || Boolean(stream);
  stop.disabled = !stream;
  captureReference.disabled = !usable;
  compare.disabled = !usable || !reference;
  clear.disabled = !reference || Boolean(request);
}

function closeCamera() {
  request?.abort();
  stream?.getTracks().forEach(track => track.stop());
  opening = false;
  stream = null;
  reference = null;
  video.srcObject = null;
  video.hidden = true;
  status.textContent = 'Kamera bağlandı. Sınaq nümunəsi silindi.';
  sync();
}

start.onclick = async () => {
  opening = true;
  sync();
  try {
    const camera = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},
    });
    if (!opening) { camera.getTracks().forEach(track=>track.stop()); return; }
    stream = camera;
    video.srcObject = stream;
    video.hidden = false;
    status.textContent = 'Kameraya düz bax. Nümunə üçün yalnız bir üz görünsün.';
  } catch {
    status.textContent = 'Kamera açıla bilmədi. Brauzerdə kamera icazəsini yoxla.';
  } finally {
    opening = false;
    sync();
  }
};
stop.onclick = closeCamera;
window.addEventListener('pagehide', closeCamera);
video.addEventListener('loadeddata', sync);
key.addEventListener('input', sync);
clear.onclick = () => {
  reference = null;
  status.textContent = 'Sınaq nümunəsi silindi.';
  sync();
};

const issues = {
  'no-face':'Kadrda üz tapılmadı.',
  multiple:'Kadrda birdən çox üz tapıldı.',
  'too-small':'Üz kadrda çox kiçikdir. Kameraya yaxınlaş.',
};

async function inspect(comparing) {
  const controller = new AbortController();
  request = controller;
  sync();
  status.textContent = 'Kadr yoxlanılır…';
  const time = performance.now();
  try {
    const scale = Math.min(1, 480 / Math.max(video.videoWidth,video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    const frame = canvas.toDataURL('image/jpeg',0.76).split(',')[1];
    canvas.width = canvas.height = 0;
    const timeout = setTimeout(()=>controller.abort('timeout'),20000);
    let data;
    try {
      const response = await fetch(endpoint,{
        method:'POST',cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+key.value.trim(),'Content-Type':'application/json'},
        body:JSON.stringify({frame, reference: comparing ? reference : undefined}),
      });
      data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Sınaq cavabı · HTTP '+response.status);
    } finally { clearTimeout(timeout); }
    if (data.status !== 'ok') {
      status.textContent = issues[data.status] || 'Bu kadrdan üz nümunəsi alınmadı.';
      return;
    }
    const timing = ' Server: '+data.serverMs+' ms. Cihazdan ümumi: '+Math.round(performance.now()-time)+' ms.';
    if (comparing) {
      if (!Number.isFinite(data.distance)) throw new Error('Müqayisə dəyəri alınmadı.');
      status.textContent = 'Üz məsafəsi: '+data.distance.toFixed(3)+'. Kiçik dəyər daha yaxın uyğunluq göstərir.'+timing;
    } else {
      if (!Array.isArray(data.descriptor) || data.descriptor.length !== 128) throw new Error('Üz nümunəsi alınmadı.');
      reference = data.descriptor;
      status.textContent = 'Nümunə yalnız bu səhifədə saxlandı.'+timing;
    }
  } catch (error) {
    if (controller.signal.reason === 'timeout') status.textContent = 'Sınağın vaxtı bitdi.';
    else if (!controller.signal.aborted) status.textContent = error.message;
  } finally {
    request = null;
    sync();
  }
}
captureReference.onclick = () => inspect(false);
compare.onclick = () => inspect(true);
