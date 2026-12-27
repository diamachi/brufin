# BruFin repository review

Reviewed the app, landing page, local storage and sync, Python server, dependency lockfile, Android wrapper and deployment configuration from baseline `9eb30b1`. Generated bundles are build outputs. This review used synthetic records and disposable databases.

## Findings and changes

| Area | Finding | Change |
| --- | --- | --- |
| Demo and offline use | The service worker could cache same-origin sync responses. | Limit caching to the app shell and assets. Skip authorized requests and remove old BruFin caches. Confirmed that a demo expense disappears on refresh with no IndexedDB database or API request. |
| Sync and restore | Malformed records could replace local data. SQLite row order could look like a change. Edits during requests could get lost. | Validate incoming collections, dates, IDs and amounts, compare by record identity, recheck local edits during sync and reject stale revisions. Apply the native HTTP preference to pairing and setup. |
| Transactions | Failed writes could close the form. Undo could discard intervening edits. | Wait for a successful save and restore only the deleted entry. |
| Recurring bills | Rounded splits could change the total. Same-name bills and moved payments could collide. | Divide in paise, distribute remaining paise to the earliest instalments and preserve distinct IDs when reposting. Use the current month for posting from All Time. |
| Loans and cards | Payoff estimates treated the last payment as a full EMI. Partial name matches could attribute expenses to the wrong card. | Model monthly interest before payment and a smaller final payment. Match exact labels and keep prior card names. |
| Copy and navigation | Stocks showed fund and deposit examples. Income could suggest expenses. The card selector used the system popup and crowded the chevron. | Reviewed all 41 placeholder sites. Added investment-specific examples and provider labels, separated suggestions by transaction type and added a padded, themed card picker with keyboard controls. |
| Readability | Zoom was restricted, the visible month differed from the accessible name and hints could be hard to read. | Allow zoom, align month labels, improve placeholder contrast and refresh the Cards, Expenses and Add transaction screenshots. |
| Dependencies | The npm scan reported six development dependency advisories. | Updated compatible lockfile versions. A clean install and repeat scan reported zero advisories at review time. |

## Verification

- `npm run typecheck`, `npm test` (24 tests), `python3 -m unittest server.test_app` (2 tests), `npm run build` and `VITE_HOSTED_DEMO_ONLY=true npm run build` passed.
- Edge with axe-core reported no violations of its WCAG 2.0/2.1 A and AA rules on the settled Dashboard, Expenses, Income, Balances, Cards, Investments & loans, Loans / EMI, Investments, Estimate returns, Add stock, Settings and Add transaction views in both themes. The landing page also passed. A scan during the Balances entrance animation flagged transient contrast. Checked again after the animation.
- Exercised card selection, keyboard dismissal, narrow layouts, investment examples and demo refresh. The hosted browser demo lasts until reload. A standalone launch uses persistent device storage and retains any existing personal data.
- Verified the Capacitor sync in an isolated copy, both Compose configurations, shell syntax, Python compilation and manifest icon paths. The Pages workflow assembles the landing page and app under separate paths.

## Remaining checks

- Test a real iOS and Android installation, offline relaunch, backup download and restore, camera pairing and simultaneous edits on two devices before recommending personal use. Run `npm run cap:sync` before building from Android Studio so bundled assets are current.
- The local Android SDK and Docker daemon were unavailable. Compose validation and automated browser checks do not cover a live container upgrade, native platform behavior, assistive technology or every animation frame. This is a code and product review, not a security certification.
