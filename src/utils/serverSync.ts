import { validateSnapshot } from './validateData';
import { browserDemoOnly, isIOSDevice } from './installMode';
/**
 * Optional server synchronization: tracks the common revision, merges local and remote snapshots, and preserves unresolved conflicts for user choice. Standalone use does not require this module to contact a server.
 */
import type { LocalDatabaseData } from './localDatabase';
import { Capacitor } from '@capacitor/core';
import {
  getLocalDatabaseData,
  verifyLocalDatabase,
  loadSyncMetadata,
  replaceLocalDatabaseData,
  saveSyncMetadata,
} from './localDatabase';

const CONFIG_KEY = 'brufin_server_sync_config_v1';
const BASE_KEY = 'server_sync_base';
const CONFLICTS_KEY = 'server_sync_conflicts';
const DEVICE_NAME_KEY = 'brufin_device_name_v1';
const ALLOW_HTTP_KEY = 'brufin_allow_http_server_v1';

export interface ServerSyncConfig {
  serverUrl: string;
  token: string;
  clientId: string;
}

export interface ServerDevice {
  clientId: string;
  name: string;
  platform: 'android' | 'ios' | 'web';
  lastSeen: number;
  online: boolean;
}

export interface SyncConflict {
  id: string;
  section: keyof LocalDatabaseData;
  itemKey: string;
  localValue: unknown;
  serverValue: unknown;
  description: string;
}

interface SyncBase {
  revision: number;
  data: LocalDatabaseData;
}

interface ServerState {
  supportsPlans?: boolean;
  revision: number;
  data: LocalDatabaseData | null;
  updatedAt?: string;
}

export interface ServerSyncStatus {
  configured: boolean;
  state: 'local' | 'setup' | 'syncing' | 'connected' | 'offline' | 'conflict';
  pending: boolean;
  conflicts: SyncConflict[];
  message: string;
  revision?: number;
  lastSyncedAt?: string;
}

const arraySections: (keyof LocalDatabaseData)[] = [
  'transactions', 'creditCards', 'recurringPayments', 'investments', 'loans', 'plans', 'bankAccounts',
  'monthlyBalances', 'paymentMethods', 'expenseCategories', 'incomeCategories',
];
const listeners = new Set<(status: ServerSyncStatus) => void>();
let status: ServerSyncStatus = {
  configured: false,
  state: 'local',
  pending: false,
  conflicts: [],
  message: 'This device only',
};
let syncPromise: Promise<void> | null = null;
let debounceTimer: number | undefined;
let monitorStarted = false;
let localChangeEpoch = 0;

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

function defaultDeviceName(): string {
  if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)) return 'Android phone';
  if (typeof navigator !== 'undefined' && /iphone|ipad/i.test(navigator.userAgent)) return 'iPhone or iPad';
  return 'BruFin browser';
}

export function getServerDeviceName(): string {
  try {
    return localStorage.getItem(DEVICE_NAME_KEY)?.trim() || defaultDeviceName();
  } catch {
    return defaultDeviceName();
  }
}

export function saveServerDeviceName(value: string): string {
  const name = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48) || defaultDeviceName();
  try { localStorage.setItem(DEVICE_NAME_KEY, name); } catch { /* Browser storage may be unavailable. */ }
  return name;
}

export function isHttpServerAllowed(): boolean {
  try { return localStorage.getItem(ALLOW_HTTP_KEY) === 'true'; } catch { return false; }
}

export function setHttpServerAllowed(allowed: boolean): void {
  try { localStorage.setItem(ALLOW_HTTP_KEY, allowed ? 'true' : 'false'); } catch { /* Browser storage may be unavailable. */ }
}

/** Reject an HTTP server URL unless the user has enabled trusted LAN/VPN HTTP connections. */
function assertHttpServerAllowed(serverUrl: string): void {
  const parsed = new URL(serverUrl);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Use a direct server URL without embedded credentials, query parameters or fragments.');
  }
  if (parsed.protocol !== 'http:') return;
  if (!Capacitor.isNativePlatform()) {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      throw new Error('This web app requires an HTTPS BruFin server. Use Tailscale Serve (no purchased domain needed), or your own HTTPS reverse proxy.');
    }
    return;
  }
  if (!isHttpServerAllowed()) {
    throw new Error('This server uses HTTP. Turn on “Allow HTTP for trusted LAN/VPN” before connecting. HTTP does not encrypt your BruFin data or access token.');
  }
}

function parseConfig(): ServerSyncConfig | null {
  if (browserDemoOnly) return null;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<ServerSyncConfig>;
    if (typeof value.serverUrl !== 'string' || typeof value.token !== 'string' || typeof value.clientId !== 'string') return null;
    return value as ServerSyncConfig;
  } catch {
    return null;
  }
}

function setStatus(next: Partial<ServerSyncStatus>) {
  status = { ...status, ...next };
  listeners.forEach((listener) => listener(status));
}

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function cloneData(data: LocalDatabaseData): LocalDatabaseData {
  return JSON.parse(JSON.stringify(data)) as LocalDatabaseData;
}

function itemKey(section: keyof LocalDatabaseData, item: unknown): string {
  if (section === 'expenseCategories' || section === 'incomeCategories') return String(item);
  return item && typeof item === 'object' && 'id' in item ? String((item as { id: unknown }).id) : '';
}

/** SQLite returns rows by ID, whereas the UI keeps entry order. Ordering alone is not an edit. */
export function sameSnapshot(a: LocalDatabaseData, b: LocalDatabaseData): boolean {
  return a.monthlyTarget === b.monthlyTarget && arraySections.every(section => {
    const left = (a[section] ?? []) as unknown[];
    const right = (b[section] ?? []) as unknown[];
    if (left.length !== right.length) return false;
    const rows = new Map(right.map(item => [itemKey(section, item), item]));
    return left.every(item => equal(item, rows.get(itemKey(section, item))));
  });
}

/** Compare each record against the shared base. Accept one-sided changes and retain competing changes as explicit conflicts. */
export function mergeSnapshots(base: LocalDatabaseData, local: LocalDatabaseData, remote: LocalDatabaseData) {
  const merged = cloneData(remote);
  const conflicts: SyncConflict[] = [];
  for (const section of arraySections) {
    const baseItems = (base[section] ?? []) as unknown[];
    const localItems = (local[section] ?? []) as unknown[];
    const remoteItems = (remote[section] ?? []) as unknown[];
    const baseMap = new Map(baseItems.map((item) => [itemKey(section, item), item]));
    const localMap = new Map(localItems.map((item) => [itemKey(section, item), item]));
    const remoteMap = new Map(remoteItems.map((item) => [itemKey(section, item), item]));
    const result = new Map(remoteMap);
    const keys = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
    for (const key of keys) {
      const baseValue = baseMap.get(key);
      const localValue = localMap.get(key);
      const serverValue = remoteMap.get(key);
      const localChanged = !equal(localValue, baseValue);
      const serverChanged = !equal(serverValue, baseValue);
      if (!localChanged) continue;
      if (!serverChanged || equal(localValue, serverValue)) {
        if (localValue === undefined) result.delete(key);
        else result.set(key, localValue);
        continue;
      }
      conflicts.push({
        id: `${section}:${key}`,
        section,
        itemKey: key,
        localValue: localValue ?? null,
        serverValue: serverValue ?? null,
        description: `${String(section)} · ${key}`,
      });
      // Hold the server copy locally until the user chooses which version to keep.
    }
    (merged as unknown as Record<string, unknown>)[section] = [...result.values()];
  }
  if (!equal(local.monthlyTarget, base.monthlyTarget) && !equal(remote.monthlyTarget, base.monthlyTarget)
      && !equal(local.monthlyTarget, remote.monthlyTarget)) {
    conflicts.push({
      id: 'monthlyTarget:budget',
      section: 'monthlyTarget',
      itemKey: 'budget',
      localValue: local.monthlyTarget,
      serverValue: remote.monthlyTarget,
      description: 'Monthly budget target',
    });
  } else if (!equal(local.monthlyTarget, base.monthlyTarget)) {
    merged.monthlyTarget = local.monthlyTarget;
  }
  return { merged, conflicts };
}

/** Send an authenticated server request with device headers and translate HTTP failures into caller-visible errors. */
async function request<T>(path: string, init: RequestInit = {}, config = parseConfig()): Promise<T> {
  if (!config) throw new Error('Connect this device to your BruFin server in Settings.');
  assertHttpServerAllowed(config.serverUrl);
  let response: Response;
  try {
    response = await fetch(`${config.serverUrl}${path}`, {
      ...init,
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        'X-BruFin-Client-Id': config.clientId,
        'X-BruFin-Device-Name': getServerDeviceName(),
        'X-BruFin-Platform': Capacitor.isNativePlatform() ? Capacitor.getPlatform() : isIOSDevice() ? 'ios' : 'web',
        ...init.headers,
      },
    });
  } catch {
    throw new Error(`Could not reach BruFin at ${config.serverUrl}. Check the server address and port 8780, and make sure this phone can reach it on the same LAN or VPN.`);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok && response.status !== 409) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Server returned HTTP ${response.status}`);
  }
  return { ...payload, _status: response.status } as T;
}

/** Get remote. Returns the value derived from the inputs and state below. */
async function getRemote(config?: ServerSyncConfig | null): Promise<ServerState> {
  const result = await request<ServerState>('/api/state', {}, config);
  if (!result.supportsPlans && getLocalDatabaseData().plans.length) {
    throw new Error('Update your BruFin server to sync goals, net worth and card payments. Your records are still on this device.');
  }
  if (!result.supportsPlans && result.data && result.data.plans === undefined) result.data.plans = [];
  if (!Number.isSafeInteger(result.revision) || result.revision < 0 ||
      (result.data !== null && (!result.data || !arraySections.every(key => Array.isArray(result.data?.[key])) ||
        !Number.isFinite(result.data.monthlyTarget) || result.data.monthlyTarget <= 0))) {
    throw new Error('Invalid server snapshot. Check the server URL and version.');
  }
  if (result.data) validateSnapshot(result.data);
  return result;
}

async function pushSnapshot(data: LocalDatabaseData, baseRevision: number, config?: ServerSyncConfig | null) {
  const activeConfig = config || parseConfig();
  if (!activeConfig) throw new Error('No server configured.');
  validateSnapshot(data);
  await verifyLocalDatabase();
  const response = await request<ServerState & { _status?: number }>('/api/state', {
    method: 'POST',
    body: JSON.stringify({
      baseRevision,
      mutationId: `${activeConfig.clientId}_${createId()}`,
      data,
    }),
  }, activeConfig);
  if (response._status !== 409 && (!Number.isSafeInteger(response.revision) || response.revision <= baseRevision || !response.data)) {
    throw new Error('Server did not confirm the saved revision.');
  }
  if (response._status !== 409 && response.data) {
    validateSnapshot(response.data);
    if (!sameSnapshot(data, response.data)) throw new Error('The server returned different records. Sync paused.');
  }
  return response;
}

async function setBase(revision: number, data: LocalDatabaseData) {
  await saveSyncMetadata<SyncBase>(BASE_KEY, { revision, data: cloneData(data) });
}

// Never replace a disputed record unless the other copy and revision can
// also be committed. A quota failure rolls back the entire transaction.
async function applyRemoteData(data: LocalDatabaseData, revision: number, base = data, conflicts: SyncConflict[] = []) {
  await replaceLocalDatabaseData(data, {
    [BASE_KEY]: { revision, data: base } satisfies SyncBase,
    [CONFLICTS_KEY]: conflicts,
  });
}

export function getServerSyncConfig(): ServerSyncConfig | null {
  return parseConfig();
}

export async function getConnectedServerDevices(): Promise<ServerDevice[]> {
  const payload = await request<{ devices?: ServerDevice[] }>('/api/devices');
  return Array.isArray(payload.devices) ? payload.devices : [];
}

export async function isServerBootstrapAvailable(serverUrlInput: string): Promise<boolean> {
  const serverUrl = serverUrlInput.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(serverUrl)) return false;
  try {
    assertHttpServerAllowed(serverUrl);
    const response = await fetch(`${serverUrl}/api/health`, { cache: 'no-store', redirect: 'error' });
    const payload = await response.json().catch(() => ({}));
    return response.ok && payload.bootstrapAvailable === true;
  } catch {
    return false;
  }
}

export async function claimServerBootstrap(serverUrlInput: string): Promise<string> {
  const serverUrl = serverUrlInput.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(serverUrl)) throw new Error('Enter a valid BruFin server URL.');
  assertHttpServerAllowed(serverUrl);
  const response = await fetch(`${serverUrl}/api/bootstrap/claim`, {
    cache: 'no-store', redirect: 'error',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.token !== 'string') {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Could not set up this server (HTTP ${response.status}).`);
  }
  return payload.token as string;
}

/** Request a short-lived pairing code from the authenticated server for displaying in a QR code. */
export async function createServerPairingCode(serverUrlInput: string, tokenInput: string) {
  const serverUrl = serverUrlInput.trim().replace(/\/+$/, '');
  const token = tokenInput.trim();
  if (!/^https?:\/\//i.test(serverUrl) || !token) throw new Error('Connect to your server before pairing another device.');
  assertHttpServerAllowed(serverUrl);
  const response = await fetch(`${serverUrl}/api/pairing`, {
    cache: 'no-store', redirect: 'error',
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.code !== 'string' || typeof payload.expiresAt !== 'number') {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Could not create a pairing code (HTTP ${response.status}).`);
  }
  return { code: payload.code as string, expiresAt: payload.expiresAt as number };
}

/** Parse the same one-time invitation in the Android QR scanner and the iPhone/web paste flow. */
export function parsePairingInvitation(raw: string): { serverUrl: string; code: string } {
  try {
    const payload = JSON.parse(raw) as { type?: unknown; version?: unknown; serverUrl?: unknown; code?: unknown };
    if (payload.type !== 'brufin-pair' || payload.version !== 1 || typeof payload.serverUrl !== 'string'
      || typeof payload.code !== 'string' || !/^[A-Za-z0-9_-]{30,128}$/.test(payload.code)) throw new Error();
    const parsed = new URL(payload.serverUrl);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error();
    return { serverUrl: payload.serverUrl.replace(/\/+$/, ''), code: payload.code };
  } catch {
    throw new Error('This is not a valid BruFin pairing invitation. Generate a new invitation in the server console.');
  }
}

/** Exchange a one-time pairing code for server credentials so the client can establish its connection. */
export async function exchangeServerPairingCode(serverUrlInput: string, code: string): Promise<string> {
  const serverUrl = serverUrlInput.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(serverUrl)) throw new Error('The pairing QR contains an invalid server URL.');
  assertHttpServerAllowed(serverUrl);
  let response: Response;
  try {
    response = await fetch(`${serverUrl}/api/pairing/exchange`, {
      cache: 'no-store', redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
  } catch {
    throw new Error(`Could not reach the server. Verify that the phone and server share the same LAN/VPN and that the configured port is open.`);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.token !== 'string') {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Could not pair with the server (HTTP ${response.status}).`);
  }
  return payload.token as string;
}

export function getServerSyncStatus(): ServerSyncStatus {
  const configured = !!parseConfig();
  return { ...status, configured, conflicts: status.conflicts };
}

export function subscribeToServerSync(listener: (value: ServerSyncStatus) => void): () => void {
  listeners.add(listener);
  listener(getServerSyncStatus());
  return () => listeners.delete(listener);
}

/** Validate and save the server connection, then initialize synchronization using the selected source of data. */
export async function configureServerSync(
  serverUrlInput: string,
  tokenInput: string,
  strategy: 'server' | 'device'
): Promise<void> {
  if (browserDemoOnly) throw new Error('Sync is unavailable in the browser demo.');
  const serverUrl = serverUrlInput.trim().replace(/\/+$/, '');
  const token = tokenInput.trim();
  if (!/^https?:\/\//i.test(serverUrl)) throw new Error('Enter a server URL beginning with http:// or https://');
  if (!token) throw new Error('Enter the server access token.');
  const config: ServerSyncConfig = {
    serverUrl,
    token,
    clientId: createId(),
  };
  setStatus({ state: 'syncing', message: 'Connecting to BruFin server…', configured: true });
  try {
    const beforeConnect = getLocalDatabaseData();
    const remote = await getRemote(config);
    await verifyLocalDatabase();
    if (beforeConnect !== getLocalDatabaseData()) throw new Error('Device records changed. Review them and connect again.');
    const local = cloneData(getLocalDatabaseData());
    if ((await loadSyncMetadata<SyncConflict[]>(CONFLICTS_KEY))?.length) {
      throw new Error('Resolve outstanding sync conflicts before replacing this connection.');
    }
    if (beforeConnect !== getLocalDatabaseData()) throw new Error('Records changed while connecting. Try again.');
    let selectedData: LocalDatabaseData;
    if (strategy === 'server' && remote.data) {
      selectedData = remote.data;
      await applyRemoteData(selectedData, remote.revision);
    } else {
      selectedData = local;
      const result = await pushSnapshot(local, remote.revision, config);
      if (result._status === 409) throw new Error('The server changed during setup. Try connecting again.');
      selectedData = result.data || local;
      await setBase(result.revision, selectedData);
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
      setStatus({ state: 'connected', pending: false, conflicts: [], revision: result.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
      return;
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    setStatus({ state: 'connected', pending: false, conflicts: [], revision: remote.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
  } catch (error) {
    setStatus({ configured: false, state: 'local', pending: false, message: 'Could not connect. Check the URL and token.' });
    throw error;
  }
}

export async function disconnectServerSync() {
  if ((await loadSyncMetadata<SyncConflict[]>(CONFLICTS_KEY))?.length) {
    throw new Error('Resolve the conflicting records first so both copies remain available.');
  }
  localStorage.removeItem(CONFIG_KEY);
  setStatus({ configured: false, state: 'local', pending: false, conflicts: [], message: 'This device only', revision: undefined });
}

/** Run a single shared synchronization attempt: fetch the remote revision, merge snapshots, and push changes while retaining offline work. */
export async function syncNow(): Promise<void> {
  if (syncPromise) return syncPromise;
  const config = parseConfig();
  if (!config) {
    setStatus({ configured: false, state: 'local', pending: false, message: 'This device only' });
    return;
  }
  const startEpoch = localChangeEpoch;
  syncPromise = (async () => {
    try {
      const storedConflicts = (await loadSyncMetadata<SyncConflict[]>(CONFLICTS_KEY)) || [];
      if (storedConflicts.length > 0) {
        setStatus({ configured: true, state: 'conflict', pending: true, conflicts: storedConflicts, message: `${storedConflicts.length} sync conflict${storedConflicts.length === 1 ? '' : 's'} need review` });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus({ configured: true, state: 'offline', pending: true, message: 'Offline · changes saved on this device' });
        return;
      }
      setStatus({ configured: true, state: 'syncing', message: 'Syncing with BruFin server…' });
      const base = await loadSyncMetadata<SyncBase>(BASE_KEY);
      if (!base) {
        setStatus({ configured: true, state: 'setup', pending: false, message: 'Choose how to connect this device in Settings' });
        return;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const remote = await getRemote(config);
        if (parseConfig()?.clientId !== config.clientId) return;
        // Read after network I/O so edits made while awaiting the server participate in the merge.
        const local = cloneData(getLocalDatabaseData());
        if (remote.revision < base.revision || (!remote.data && base.revision > 0) ||
            (remote.data && remote.revision === base.revision && !sameSnapshot(remote.data, base.data))) {
          throw new Error('Server history changed. Review both copies before reconnecting.');
        }
        if (!remote.data) {
          const initial = await pushSnapshot(local, remote.revision, config);
          if (initial._status === 409) continue;
          await setBase(initial.revision, initial.data || local);
          setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: initial.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
          return;
        }
        const localChanged = !sameSnapshot(local, base.data);
        const serverChanged = remote.revision !== base.revision;
        if (!localChanged && serverChanged) {
          await applyRemoteData(remote.data, remote.revision);
          setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: remote.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
          return;
        }
        if (localChanged && serverChanged) {
          const { merged, conflicts } = mergeSnapshots(base.data, local, remote.data);
          if (conflicts.length) {
            await applyRemoteData(merged, remote.revision, remote.data, conflicts);
            setStatus({ configured: true, state: 'conflict', pending: true, conflicts, revision: remote.revision, message: `${conflicts.length} sync conflict${conflicts.length === 1 ? '' : 's'} need review` });
            return;
          }
          if (sameSnapshot(merged, remote.data)) {
            await applyRemoteData(remote.data, remote.revision);
            setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: remote.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
            return;
          }
          const beforePush = localChangeEpoch;
          const pushed = await pushSnapshot(merged, remote.revision, config);
          if (pushed._status === 409 || beforePush !== localChangeEpoch) continue;
          if (parseConfig()?.clientId !== config.clientId) return;
          await applyRemoteData(merged, pushed.revision, pushed.data || merged);
          setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: pushed.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
          return;
        }
        if (localChanged) {
          const pushed = await pushSnapshot(local, remote.revision, config);
          if (pushed._status === 409) continue;
          await setBase(pushed.revision, pushed.data || local);
          setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: pushed.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
          return;
        }
        setStatus({ configured: true, state: 'connected', pending: false, conflicts: [], revision: remote.revision, message: 'Connected · up to date', lastSyncedAt: new Date().toISOString() });
        return;
      }
      throw new Error('The server kept changing. Wait a moment, then sync again.');
    } catch (error) {
      setStatus({ configured: true, state: 'offline', pending: true, message: error instanceof Error ? `Sync pending · ${error.message}` : 'Sync pending · server unavailable' });
    }
  })().finally(() => {
    syncPromise = null;
    if (localChangeEpoch !== startEpoch && parseConfig() && status.state !== 'conflict') {
      window.setTimeout(() => { void syncNow(); }, 100);
    }
  });
  return syncPromise;
}

/** Apply the chosen local or server value, persist the remaining conflicts, and resume synchronization. */
export async function resolveServerSyncConflict(conflictId: string, choice: 'local' | 'server') {
  const conflicts = (await loadSyncMetadata<SyncConflict[]>(CONFLICTS_KEY)) || [];
  const conflict = conflicts.find((item) => item.id === conflictId);
  if (!conflict) return;
  const snapshot = getLocalDatabaseData();
  const currentValue = conflict.section === 'monthlyTarget' ? snapshot.monthlyTarget :
    (snapshot[conflict.section] as unknown[]).find(item => itemKey(conflict.section, item) === conflict.itemKey) ?? null;
  const editedSinceConflict = !equal(currentValue, conflict.serverValue);
  if (editedSinceConflict) {
    if (!window.confirm('This record changed again. Keep the newest device edit instead of either earlier copy?')) return;
  }
  const remaining = conflicts.filter((item) => item.id !== conflictId);
  if (!editedSinceConflict && choice === 'local') {
    const data = cloneData(getLocalDatabaseData());
    if (conflict.section === 'monthlyTarget') {
      data.monthlyTarget = Number(conflict.localValue);
    } else {
      const current = data[conflict.section] as unknown[];
      const withoutItem = current.filter((item) => itemKey(conflict.section, item) !== conflict.itemKey);
      const nextValue = conflict.localValue;
      (data as unknown as Record<string, unknown>)[conflict.section] = nextValue === null ? withoutItem : [...withoutItem, nextValue];
    }
    await replaceLocalDatabaseData(data, { [CONFLICTS_KEY]: remaining });
  } else {
    await saveSyncMetadata(CONFLICTS_KEY, remaining);
  }
  setStatus({ conflicts: remaining, state: remaining.length ? 'conflict' : 'syncing', pending: true, message: remaining.length ? `${remaining.length} sync conflicts need review` : 'Applying your choice…' });
  if (remaining.length === 0) await syncNow();
}

/** Subscribe to local data and connectivity changes, debouncing writes and retrying synchronization after reconnection. */
export function startServerSyncMonitor() {
  if (browserDemoOnly) return;
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;
  const onChange = () => {
    if (!parseConfig()) return;
    localChangeEpoch += 1;
    setStatus({ pending: true, message: 'Changes saved · waiting to sync' });
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => { void syncNow(); }, 700);
  };
  const onReconnect = () => { void syncNow(); };
  window.addEventListener('brufin:data-changed', onChange);
  window.addEventListener('online', onReconnect);
  window.addEventListener('focus', onReconnect);
  if (parseConfig()) void syncNow();
  window.setInterval(() => { if (document.visibilityState === 'visible' && parseConfig()) void syncNow(); }, 30_000);
}
