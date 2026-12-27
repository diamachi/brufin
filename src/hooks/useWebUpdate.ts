import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { version } from '../../package.json';
import { browserDemoOnly } from '../utils/installMode';
import { hasPendingWrites } from '../utils/localDatabase';
import { checkBeforeReload, type WebBuild } from '../utils/updateSafety';
import { preferences } from '../utils/preferences';

export const webVersion = version;
export const webApp = !Capacitor.isNativePlatform();
const enabled = webApp && import.meta.env.PROD;
const seenKey = 'brufin_seen_web_version';
const interval = 30 * 60 * 1000;

export function availableVersion(remote: { version: string; entry: string }, currentEntry: string) {
  if (typeof remote?.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(remote.version) ||
      typeof remote.entry !== 'string' || !/^assets\/[\w.-]+\.js$/.test(remote.entry)) {
    throw new Error('Invalid web build');
  }
  const current = version.split('.').map(Number);
  const difference = remote.version.split('.').map((n, i) => Number(n) - current[i]).find(n => n !== 0);
  if (difference !== undefined) return difference > 0 ? remote.version : null;
  return remote.entry === currentEntry ? null : version;
}

export function useWebUpdate(onboarded: boolean) {
  const [build, setBuild] = useState<WebBuild | null>(null);
  const [preflight, setPreflight] = useState<string | null>(null);
  const guard = useRef<AbortController | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  const [showNotes, setShowNotes] = useState(() => {
    if (!enabled || browserDemoOnly || !onboarded) return false;
    try { return preferences.getItem(seenKey) !== version; } catch { return false; }
  });

  useEffect(() => {
    if (enabled && !browserDemoOnly && !showNotes) {
      try { preferences.setItem(seenKey, version); } catch { /* Storage unavailable. */ }
    }
  }, [showNotes]);

  const check = useCallback(async (manual = true) => {
    if (!enabled || request.current || guard.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setChecking(true);
    try {
      const response = await fetch('./version.json', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Version unavailable');
      const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
      const remote: WebBuild = await response.json();
      const next = availableVersion(remote, entry?.getAttribute('src')?.replace(/^\.\//, '') ?? '');
      if (request.current !== controller) return;
      setBuild(next ? remote : null);
      setMessage(manual && !next ? 'You’re up to date.' : '');
      if (manual) setDismissed(false);
    } catch {
      if (manual && request.current === controller) setMessage('Couldn’t check for updates. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void check(false);
    };
    refresh();
    const timer = window.setInterval(refresh, interval);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      guard.current?.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [check]);

  function cancel() {
    guard.current?.abort();
    guard.current = null;
    setPreflight(null);
  }

  async function apply() {
    if (!build || guard.current || checking) return;
    if (hasPendingWrites()) return window.alert('BruFin is still saving. Try again in a moment.');
    const warning = browserDemoOnly ? 'Updating resets all demo changes.' : 'Save unfinished edits first. BruFin will check your saved records and the update files before reloading.';
    if (!window.confirm(warning + ' Continue?')) return;
    const controller = new AbortController();
    guard.current = controller;
    setPreflight('');
    const timer = window.setTimeout(() => {
      if (guard.current === controller) {
        cancel();
        setPreflight('The checks took too long. Check your connection and device storage, then try again.');
      }
    }, 30000);
    const problem = await checkBeforeReload(build, controller.signal);
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    guard.current = null;
    if (problem || hasPendingWrites()) {
      setPreflight(problem || 'Records are being saved. Wait a moment and try again.');
      return;
    }
    window.location.reload();
  }

  return { enabled, available: build?.version, dismissed, checking, message, check, apply, showNotes, preflight, cancel,
    dismiss: () => setDismissed(true), closeNotes: () => setShowNotes(false) };
}

export type WebUpdate = ReturnType<typeof useWebUpdate>;
