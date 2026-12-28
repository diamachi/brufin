# BruFin 0.9.3 review

Scope includes JSON recovery, transaction history, web storage, update and sync paths, Python server, Android configuration, Docker defaults and npm dependencies. This was a source review and functional test with synthetic records. Physical mobile devices, native dependencies and container operating system packages were outside the test coverage.

## Recovery

In a standalone simulation in headless Edge, import 4,000 expenses and 1,000 income entries over 28 days, a monthly target of 58,000 and a stock with a zero current value. Use **Save backup**. Load those downloaded bytes into a fresh browser profile through **Settings → Sync & data → Import JSON Backup File**. Reload and export again. Each comparison matched after excluding only the export timestamp. Tested 0.9.2 to itself, 0.9.3 to itself and 0.9.2 to 0.9.3. The JSON schema remains version 2.

Before restoring, save a private copy of any current records you want to keep. Replacing records can propagate to connected devices. Local recovery points share the device's storage and can disappear along with the ledger. The export covers financial data. Plan to reconnect sync separately.

## Security findings

- **High priority for new servers.** Both Compose examples used to allow the first visitor to claim an empty instance. Both now default to requiring the generated token. Existing environment overrides remain in force. Check BRUFIN_ALLOW_FIRST_RUN_PAIRING and disable it unless actively setting up on a controlled network. See [setup](SELF_HOSTING.md).
- **Device privacy.** Disabled Android automatic app backup, excluded private storage from cloud and device transfer rules, narrowed file sharing and disabled Capacitor logging. Use an explicit JSON backup before switching devices. [Android describes manufacturer differences](https://developer.android.com/identity/data/autobackup). See also [Capacitor configuration](https://capacitorjs.com/docs/config).
- **Browser defenses.** Added a [content security policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) for the hosted app and self-hosted server, plus anti-framing headers on the latter. Connections to user-selected HTTP and HTTPS servers remain possible. Sync rejects URLs containing credentials, queries or fragments, disables caching and rejects redirects. Two isolated clients synced through a temporary loopback SQLite server.
- **Remaining exposure.** JSON exports, the local ledger and SQLite files lack app-level encryption. The shared bearer token in local storage gives full server access. Use HTTPS and private storage with restricted permissions. Keep the server private. Other sites on the same GitHub Pages origin share a trust boundary. A dedicated origin would improve isolation but changing origin requires a migration plan and a verified backup.
- npm audit reported zero known advisories at review time. Tests cover private state access, disabled setup, URL checks, stale writes and retries. These checks cannot establish the absence of vulnerabilities.

## Performance

Production builds served on loopback in headless Edge at 1200 × 840, service workers blocked. From Dashboard, measure from clicking a tab to history mount plus two animation frames. Each tab had one first visit and three repeat visits. Element counts include all descendants of main.

| View | First visit, ms | Repeat median, ms | Elements |
| --- | ---: | ---: | ---: |
| Expenses 0.9.2 | 360 | 226 | 80,178 |
| Expenses 0.9.3 | 357 | 46 | 2,044 |
| Income 0.9.2 | 350 | 92 | 24,178 |
| Income 0.9.3 | 347 | 47 | 2,454 |

The new views group once per filtered dataset, sort dates and render 100 rows initially. Verified expansion to 200 and search beyond the initial batch. Tests check totals across a partially displayed day. First visits showed little change. These small samples describe one desktop environment.

Remaining costs include rendering every row after repeated expansion, full snapshot comparisons for safe persistence and visible-client sync every 30 seconds. Profile first-load rendering on phones and measure unchanged sync traffic before changing persistence or revision checks.
