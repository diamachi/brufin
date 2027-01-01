import { createContext } from 'react';
import { browserDemoOnly } from '../utils/installMode';

export const Privacy = createContext(false);

export function DataGuide() {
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
        Loading BruFin and checking for updates only requests app files. Your ledger stays on this device.
      </p>
      <p className="mt-2">
        Only share exports with people you trust. JSON and CSV files are readable by anyone with access. The
        eye button hides amounts on screen only.
      </p>
      {!browserDemoOnly && (
        <>
          <p className="mt-2">
            Use Save backup and check the file before switching phones. In Data, import a JSON backup
            or choose a recovery point. Restoring replaces records on this device.
          </p>
          <p className="mt-2">
            Data → Delete All Data clears the ledger and local recovery copies. Delete exported
            backups separately.
          </p>
        </>
      )}
    </details>
  );
}
