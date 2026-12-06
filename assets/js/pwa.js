if (window.isSecureContext && 'serviceWorker' in navigator) {
  const worker = new URL('../../sw.js', import.meta.url);
  navigator.serviceWorker.register(worker).catch(error => {
    console.warn('VitrinOps PWA:', error.message);
  });
}
