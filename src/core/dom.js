import { state } from './state.js';
import { formatCoachDate } from '../domain/coach-settings.js';
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export function formatDate(value, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  const timeZone = state.profile?.role === 'coach' ? state.coachSettings?.timezone : null;
  if (timeZone) return formatCoachDate(value, timeZone, options);
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('fr-FR', options).format(date);
}

export function formatTime(value) { return value ? String(value).slice(0, 5) : '—'; }

export function toast(message, type = 'success') {
  const node = $('#toast');
  if (!node) return;
  node.textContent = message;
  node.dataset.type = type;
  node.classList.add('visible');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => node.classList.remove('visible'), 3600);
}

let dialogScrollState = null;
let skipNextDialogCloseEvent = false;

function lockPageBehindDialog() {
  if (dialogScrollState) return;
  const body = document.body;
  const root = document.documentElement;
  const y = window.scrollY || window.pageYOffset || 0;
  const properties = ['position', 'top', 'left', 'right', 'width', 'overflow'];
  const bodyStyles = Object.fromEntries(properties.map(name => [name, {
    value: body.style.getPropertyValue(name),
    priority: body.style.getPropertyPriority(name)
  }]));
  const rootOverflow = {
    value: root.style.getPropertyValue('overflow'),
    priority: root.style.getPropertyPriority('overflow')
  };
  dialogScrollState = { y, bodyStyles, rootOverflow };
  root.style.setProperty('overflow', 'hidden');
  body.style.setProperty('position', 'fixed');
  body.style.setProperty('top', '-' + y + 'px');
  body.style.setProperty('left', '0');
  body.style.setProperty('right', '0');
  body.style.setProperty('width', '100%');
  body.style.setProperty('overflow', 'hidden');
}

function unlockPageBehindDialog() {
  if (!dialogScrollState) return;
  const { y, bodyStyles, rootOverflow } = dialogScrollState;
  dialogScrollState = null;
  for (const [name, saved] of Object.entries(bodyStyles)) {
    if (saved.value) document.body.style.setProperty(name, saved.value, saved.priority);
    else document.body.style.removeProperty(name);
  }
  if (rootOverflow.value) document.documentElement.style.setProperty('overflow', rootOverflow.value, rootOverflow.priority);
  else document.documentElement.style.removeProperty('overflow');
  window.scrollTo(0, y);
}

const appDialog = $('#app-dialog');
if (appDialog && !appDialog.dataset.scrollLockReady) {
  appDialog.dataset.scrollLockReady = 'true';
  appDialog.addEventListener('close', () => {
    if (skipNextDialogCloseEvent) {
      skipNextDialogCloseEvent = false;
      return;
    }
    unlockPageBehindDialog();
  });
}

export function showDialog(content) {
  const dialog = $('#app-dialog');
  // If a dialog is reopened before the previous close event is dispatched,
  // release the previous page lock now and ignore that stale close event.
  if (!dialog.open && dialogScrollState) {
    skipNextDialogCloseEvent = true;
    unlockPageBehindDialog();
  }
  $('#dialog-content').innerHTML = content;
  lockPageBehindDialog();
  if (!dialog.open) dialog.showModal();
}
export function closeDialog() { const dialog = $('#app-dialog'); if (dialog.open) dialog.close(); }
