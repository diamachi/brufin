import QRCode from 'qrcode';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const tokenInput = el<HTMLInputElement>('token');
const address = el<HTMLInputElement>('address');
const invite = el<HTMLTextAreaElement>('invite-text');
const qr = el<HTMLImageElement>('qr');
const generate = el<HTMLButtonElement>('generate');
const refresh = el<HTMLButtonElement>('refresh');
let token = '';
let expiresAt = 0;
let session = 0;

type Health = { ok: boolean; version?: string; mode?: 'server' | 'web'; bootstrapAvailable?: boolean };
type Device = { clientId: string; name: string; platform: string; lastSeen: number; online: boolean };
address.value = location.origin;
el('http-warning').hidden = location.protocol !== 'http:';

function message(text: string, error = false) {
  const node = el('message');
  node.textContent = text;
  node.classList.toggle('error', error);
}
function clearInvitation() {
  expiresAt = 0;
  invite.value = '';
  qr.removeAttribute('src');
  el('invitation').hidden = true;
}
function lock() {
  session++;
  token = '';
  tokenInput.value = '';
  clearInvitation();
  el('signin').hidden = false;
  el('management').hidden = true;
  el('devices').replaceChildren();
  el('device-count').textContent = 'Loading devices…';
}
async function request<T>(path: string, credential = '', method = 'GET'): Promise<T> {
  const headers: Record<string, string> = {};
  if (credential) headers.Authorization = 'Bearer ' + credential;
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { method, headers, cache: 'no-store', redirect: 'error', credentials: 'omit', ...(method === 'POST' ? { body: '{}' } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(response.status === 401 ? 'Access token or invitation not accepted.' : data.error || 'Server request failed.');
  return data as T;
}
function renderDevices(devices: Device[]) {
  el('device-count').textContent = devices.length ? devices.filter(device => device.online).length + ' online · ' + devices.length + ' known' : 'No clients have synced yet.';
  const list = el('devices');
  list.replaceChildren();
  for (const device of devices) {
    const row = document.createElement('li');
    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = device.name;
    const detail = document.createElement('span');
    detail.textContent = (device.platform === 'ios' ? 'iPhone / iPad' : device.platform === 'android' ? 'Android' : 'Web') + ' · Last seen ' + new Date(device.lastSeen * 1000).toLocaleString();
    const online = document.createElement('span');
    online.className = device.online ? 'online' : '';
    online.textContent = device.online ? 'Online' : 'Offline';
    info.append(name, detail);
    row.append(info, online);
    list.append(row);
  }
}
async function updateDevices() {
  if (!token || refresh.disabled) return;
  const active = session;
  refresh.disabled = true;
  try {
    const result = await request<{ devices: Device[] }>('/api/devices', token);
    if (active === session) renderDevices(result.devices);
  } catch (error) {
    if (active === session) message('Could not refresh devices: ' + (error instanceof Error ? error.message : 'Server unavailable'), true);
  } finally { refresh.disabled = false; }
}
async function unlock(credential: string) {
  const devices = await request<{ devices: Device[] }>('/api/devices', credential);
  token = credential;
  tokenInput.value = '';
  session++;
  el('signin').hidden = true;
  el('management').hidden = false;
  el('bootstrap').hidden = true;
  renderDevices(devices.devices);
  message('Console unlocked. The access token is kept only in this page.');
}

el<HTMLFormElement>('login').addEventListener('submit', async event => {
  event.preventDefault();
  const button = el('login').querySelector('button')!;
  button.disabled = true;
  try { await unlock(tokenInput.value.trim()); }
  catch (error) { message(error instanceof Error ? error.message : 'Could not unlock console.', true); }
  finally { button.disabled = false; }
});
el<HTMLButtonElement>('bootstrap').addEventListener('click', async event => {
  const button = event.currentTarget as HTMLButtonElement;
  if (!confirm('Claim this empty server? Only proceed if you control this private network.')) return;
  button.disabled = true;
  try { await unlock((await request<{ token: string }>('/api/bootstrap/claim', '', 'POST')).token); }
  catch (error) { message(error instanceof Error ? error.message : 'Setup failed.', true); }
  finally { button.disabled = false; }
});
el('lock').addEventListener('click', () => { lock(); message('Console locked. Any unexpired invitation is still valid until used or expired.'); });
el('refresh').addEventListener('click', () => void updateDevices());

generate.addEventListener('click', async () => {
  if (!token) return;
  const active = session;
  clearInvitation();
  generate.disabled = true;
  try {
    const url = new URL(address.value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Enter a direct HTTP or HTTPS server origin without a path, credentials, query or fragment.');
    if (['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(url.hostname)) throw new Error('Use a LAN or VPN address reachable from the other device, not localhost.');
    const pairing = await request<{ code: string; expiresAt: number }>('/api/pairing', token, 'POST');
    const payload = JSON.stringify({ type: 'brufin-pair', version: 1, serverUrl: url.origin, code: pairing.code });
    const image = await QRCode.toDataURL(payload, { width: 280, margin: 2, errorCorrectionLevel: 'M' });
    if (active !== session) return;
    invite.value = payload;
    qr.src = image;
    expiresAt = pairing.expiresAt;
    el('invitation').hidden = false;
    tick();
    message('Invitation created. Generate a new one for each client.');
  } catch (error) {
    if (active === session) message(error instanceof Error ? error.message : 'Could not create invitation.', true);
  } finally { generate.disabled = false; }
});
el('copy').addEventListener('click', async () => {
  if (!expiresAt || Date.now() >= expiresAt * 1000) return;
  try {
    await navigator.clipboard.writeText(invite.value);
    message('Invitation copied. Paste it into BruFin on the other client.');
  } catch {
    invite.focus();
    invite.select();
    message('Invitation selected. Copy it manually.');
  }
});
function tick() {
  if (!expiresAt) return;
  const left = Math.max(0, Math.ceil(expiresAt - Date.now() / 1000));
  if (!left) { clearInvitation(); message('Invitation expired. Generate another one.'); return; }
  el('expires').textContent = 'Expires in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
}
window.setInterval(tick, 1000);
window.setInterval(() => { if (document.visibilityState === 'visible') void updateDevices(); }, 15000);
void request<Health>('/api/health').then(health => {
  el('health').textContent = health.ok ? '● Server online' : 'Server unavailable';
  el('version').textContent = 'v' + (health.version || 'unknown');
  el('mode').textContent = health.mode === 'web' ? 'Web + sync mode' : 'Server-only mode';
  el('dashboard').hidden = health.mode !== 'web';
  el('bootstrap').hidden = !health.bootstrapAvailable;
}).catch(() => { el('health').textContent = 'Server unavailable'; });
