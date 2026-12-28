import { createContext } from 'react';
import { browserDemoOnly } from '../utils/installMode';

export const Privacy = createContext(false);

export function DataGuide({ connected }: { connected: boolean }) {
  return (
    <details className="bf-panel">
      <summary className="font-bold cursor-pointer py-1">Privacy & data</summary>
      {browserDemoOnly ? (
        <p>
          The public demo keeps changes in memory until refresh. Install BruFin to start with a separate,
          empty ledger.
        </p>
      ) : (
        <p>
          Your ledger and recovery copies live in this app’s storage on the device. Clearing storage or
          uninstalling can erase them.
        </p>
      )}
      <p className="mt-2">
        {connected
          ? 'Sync is on. Your configured server receives financial records and device details.'
          : 'Sync is off. Loading the web app and checking for updates requests app files. These requests do not send your ledger.'}
      </p>
      <p className="mt-2">
        Only share exports with people you trust. JSON and CSV files are readable by anyone with access. The
        eye button hides amounts on screen only.
      </p>
      {!browserDemoOnly && (
        <>
          <p className="mt-2">
            Use Save backup and check the file before switching phones. In Sync & data, import a JSON backup
            or choose a recovery point. Restoring can replace records on synced devices.
          </p>
          <p className="mt-2">
            Sync & data → Delete All Data clears the ledger and local recovery copies. If connected, deletion
            also syncs. Disconnect first to clear just this device. Delete exported files and separate server
            backups separately.
          </p>
        </>
      )}
    </details>
  );
}
