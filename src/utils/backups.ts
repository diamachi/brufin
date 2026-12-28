import { Capacitor, registerPlugin } from '@capacitor/core';
import { isIOSDevice } from './installMode';
import { getLocalDatabaseData, hasPendingWrites, type LocalDatabaseData } from './localDatabase';

const documents = registerPlugin<{ save(options: { name: string; contents: string }): Promise<void> }>('BackupDocument');

export function backupFile(data: LocalDatabaseData, created = new Date().toISOString()) {
  const contents = JSON.stringify({ ...data, appName: 'BruFin', version: 2, exportedAt: created }, null, 2);
  const name = 'brufin_backup_' + created.replace(/[:.]/g, '-') + '.json';
  return new File([contents], name, { type: 'application/json' });
}

// iOS requires a user gesture. Do not await storage/network operations before share().
export async function saveBackupFile(file: File): Promise<'written' | 'requested' | 'cancelled'> {
  if (Capacitor.getPlatform() === 'android') {
    try {
      await documents.save({ name: file.name, contents: await file.text() });
      return 'written';
    } catch (error) {
      if ((error as {code?: string}).code === 'CANCELLED') return 'cancelled';
      throw error;
    }
  }
  if (isIOSDevice() && navigator.share) {
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return 'requested';
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
      // Some WebKit versions decline JSON even after canShare accepted it.
    }
  }
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  try { link.click(); } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return 'requested';
}

export function exportDatabaseJSON() {
  try {
    if (hasPendingWrites()) return alert('A save is still in progress. Try again in a moment.');
    void saveBackupFile(backupFile(getLocalDatabaseData())).catch(() => alert('Unable to export. Check available space and try again.'));
  } catch { alert('Unable to create a backup.'); }
}

export const DAY = 86_400_000;
export type Schedule = { days: number; started: number; changed: number; confirmed: number; snooze: number };

export function reminderDue(state: Schedule, now: number) {
  return state.days > 0 && state.changed > state.confirmed && now >= state.snooze &&
    now >= (state.confirmed || state.started) + state.days * DAY;
}
