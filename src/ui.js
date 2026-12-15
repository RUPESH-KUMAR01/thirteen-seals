// DOM helpers: panel, toast, HUD writes that only touch the DOM on change.
const $ = id => document.getElementById(id);
export { $ };
const cache = new Map();
export function setText(id, s) { if (cache.get(id) !== s) { cache.set(id, s); $(id).textContent = s; } }
export function setStyle(el, prop, val) { const k = el.id + prop; if (cache.get(k) !== val) { cache.set(k, val); el.style[prop] = val; } }

let panelClose = null, afterClose = null;
export const onPanelClosed = fn => { afterClose = fn; };
export const panelOpen = () => !$('panel').classList.contains('hidden');
export function openPanel(html, onClose) {
  $('panelBox').innerHTML = html; $('panel').classList.remove('hidden'); panelClose = onClose || null;
  const f = $('panelBox').querySelector('button'); f?.focus({ preventScroll: true });
  if (document.pointerLockElement) document.exitPointerLock(); // menus need the cursor
  return $('panelBox');
}
export function closePanel() {
  if (!panelOpen()) return;
  $('panel').classList.add('hidden'); $('panelBox').innerHTML = '';
  const c = panelClose; panelClose = null; c?.(); afterClose?.();
}

let toastT = 0;
export function toast(msg, secs = 2.2) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), secs * 1000); }
export function flash(color = '#fff', a = 0.6) { const f = $('flash'); f.style.transition = 'none'; f.style.background = color; f.style.opacity = a; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = 0; }); }
