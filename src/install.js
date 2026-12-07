const open = document.querySelector('#install-open');
const dialog = document.querySelector('#install-dialog');
const install = document.querySelector('#install-confirm');
const status = document.querySelector('#offline-status');
const bundledApp = location.origin === 'https://appassets.androidplatform.net';
if (bundledApp) {
  document.querySelector('#history-export').hidden = true;
  const panel = document.querySelector('#hardware-view');
  const shell = panel.querySelector('.hardware-shell');
  panel.style.marginInline = 'auto';
  shell.style.transformOrigin = 'top center';
  let frame;
  const fit = () => {
    shell.style.transform = ''; panel.style.height = ''; panel.style.overflow = '';
    if (panel.hidden) return;
    const height = shell.offsetHeight;
    const padding = panel.offsetHeight - height;
    const scale = Math.min(1,(innerHeight - document.querySelector('.site-header').offsetHeight - padding - 8) / height);
    const smallestKey = Math.min(...Array.from(panel.querySelectorAll('button'),key => Math.min(key.offsetWidth,key.offsetHeight)));
    // Ponytail: 24px target floor; shorter windows scroll until a compact keypad is needed.
    if (scale < 1 && scale * smallestKey >= 24) {
      shell.style.transform = 'scale(' + scale + ')';
      panel.style.height = height * scale + padding + 'px'; panel.style.overflow = 'clip';
    }
  };
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
  new ResizeObserver(schedule).observe(panel);
  window.addEventListener('resize',schedule);
}
let prompt, updateReady = false;
const standalone = matchMedia('(display-mode: standalone)');
const sync = () => { open.hidden = !updateReady && (bundledApp || standalone.matches || navigator.standalone === true); };
sync(); standalone.addEventListener('change',sync);
open.addEventListener('click',() => updateReady ? location.reload() : dialog.showModal());
document.querySelector('#install-close').addEventListener('click',() => dialog.close());
window.addEventListener('beforeinstallprompt',event => {
  event.preventDefault(); prompt = event; install.hidden = false;
});
install.addEventListener('click',async () => {
  if (!prompt) return;
  try {
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === 'accepted') dialog.close();
  } catch { status.textContent = 'Use your browser’s installation menu to add 100MS.'; }
  prompt = null; install.hidden = true;
});
window.addEventListener('appinstalled',() => { prompt = null; install.hidden = true; open.hidden = true; dialog.close(); });

if (!bundledApp && 'serviceWorker' in navigator && window.isSecureContext) {
  let controller = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const previous = controller;
    controller = navigator.serviceWorker.controller;
    if (!previous || !controller || previous === controller) return;
    updateReady = true;
    open.textContent = '↻ Update';
    open.setAttribute('aria-label', 'Reload to update the calculator');
    status.textContent = 'Update ready. Press Update to reload with your saved calculations.';
    sync();
  });
  navigator.serviceWorker.register(new URL('../sw.js',import.meta.url),{updateViaCache:'none'}).then(registration => {
    const update = async () => {
      if (updateReady) return;
      if (registration.waiting) status.textContent = 'Update ready. Close all 100MS windows and reopen to use it.';
      else if (registration.active && 'caches' in window && (await caches.keys()).some(key => key.startsWith('100ms:' + registration.scope + ':'))) status.textContent = 'Offline ready. You can reopen and calculate without a connection.';
    };
    update().catch(() => {});
    registration.addEventListener('updatefound',() => {
      registration.installing?.addEventListener('statechange',() => { update().catch(() => {}); });
    });
    navigator.serviceWorker.ready.then(update).catch(() => {});
  }).catch(() => { status.textContent = 'Offline storage is unavailable here. You can still calculate while this page is open.'; });
} else status.textContent = 'This browser cannot prepare offline use. You can still calculate while this page is open.';
