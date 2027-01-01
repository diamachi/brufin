<div align="center">
  <img src="public/icon.svg" alt="BruFin icon" width="88" />
  <h1>BruFin</h1>
  <p><strong>Brewing calmer finances.</strong><br />A private, local-first personal finance tracker for the web and Android.</p>
  <p>
    <a href="https://github.com/diamachi/brufin/actions/workflows/android-apk.yml"><img src="https://github.com/diamachi/brufin/actions/workflows/android-apk.yml/badge.svg?branch=main" alt="Android build status" /></a>
    <a href="https://github.com/diamachi/brufin/releases/latest"><img src="https://img.shields.io/github/v/release/diamachi/brufin?label=release" alt="Latest release" /></a>
    <a href="#license"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0" /></a>
  </p>
</div>

Track spending, balances, cards, loans and investments on Android or in the iPhone Home Screen app. Start with sample data or an empty ledger. Each installation keeps its own records.

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#privacy--data-storage">Privacy &amp; storage</a> ·
  <a href="#get-brufin">Get BruFin</a> ·
  <a href="#updating-brufin">Updating</a> ·
  <a href="#development">Development</a>
</p>

**Website:** [diamachi.github.io/brufin](https://diamachi.github.io/brufin/)

## Features

| Area | What you can do |
| --- | --- |
| **Dashboard** | Review monthly income, spending, budget remaining, category breakdown, balances, card activity, and loans. |
| **Transactions** | Record income and expenses with categories, dates, payment methods, notes, search, filters, and quick entry. |
| **Recurring bills** | Set monthly or split-payment schedules, see due dates, and post bills into expenses when paid. |
| **Balances** | Track opening and closing liquid balances by month, compare changes, and optionally enable balance prompts. |
| **Cards** | Manage credit cards, limits, statement dates, and card-linked spending. |
| **Investments & loans** | Enter cost and current value for each holding, see gains or losses, and project growth with optional monthly contributions. Record loans and explore extra repayments. |
| **Categories** | Add, remove, and restore default income and expense categories in Settings, or add a new category right inside the transaction form. Existing transactions keep their saved category label. |
| **Payment methods** | Use the defaults (UPI, cash, debit card, net banking) or add your own channel — Sodexo, cheque, forex card, and so on — from Settings or the transaction form. |
| **Data tools** | Export JSON backups or transaction CSVs; import backups; preview older BruFin exports and restore only new transactions. |
| **Personalization** | Switch between light/dark modes and BruFin/monochrome palettes, pick a discrete display size with instant undo/reset, and optionally show storage and memory diagnostics. |
| **Guided tour** | First-run coach marks point out the budget card, month picker, quick add, navigation, and settings, and the final step can jump straight to the customization shortcuts. Replay it from Settings → General, or switch on "Show on next launch" to see it when BruFin opens again. |
| **Demo mode** | Explore with sample records, then clear them and begin with an empty local database. |

Investment and loan figures are estimates based on values you enter. BruFin does not fetch live market, bank, or lender data.

## Privacy & data storage

BruFin stores financial records in IndexedDB (`brufin-local`) on your device. Display preferences live in `localStorage`. No account is required.

- **Web:** IndexedDB is managed by the browser and scoped to the exact origin and browser profile. For example, `localhost`, a LAN IP address, and a deployed domain each have separate data. The browser controls the physical files; BruFin does not create a separate database file you can move directly. The on-disk location varies by browser and operating system, so inspect it through the browser's developer tools.
- **Android:** IndexedDB is held in the app's private WebView data area for application ID `com.diamachi.brufin`. Android isolates that storage from other apps; it is not exposed as a normal document or standalone SQLite file.
- **Backups:** Export a JSON backup regularly if you want a portable copy. Backups are unencrypted and contain financial records, so store them somewhere private. Clearing browser data or clearing/uninstalling the Android app can remove local records.

## Get BruFin

The current source version is **v0.9.7** (`versionCode` 25).

| Platform | How to get it |
| --- | --- |
| **Android** | Download the signed APK from [GitHub Releases](https://github.com/diamachi/brufin/releases) and install it over the existing app. |
| **iOS (web app)** | Open [diamachi.github.io/brufin](https://diamachi.github.io/brufin/) on your iPhone, tap **For iOS · Add to Home Screen**, and follow the Safari guide. It runs as an installed PWA with data stored on your iPhone. |
| **Web demo** | Try the browser demo at [diamachi.github.io/brufin/app](https://diamachi.github.io/brufin/app/). The hosted browser demo keeps changes in memory until refresh or close. It never opens the installed database or syncs. Install the PWA or Android app to start with your own records. |
| **Web (development)** | Run from source with `npm run dev` — see [Run on the web](#run-on-the-web). |

### Updating the web app

Save any edits and reopen BruFin online to get the first version with update notices. From 0.9.1 onward, the app checks its own host on launch, when you return or reconnect, and every 30 minutes while visible. You can also use **Settings → General → Check for updates**. Choose **Update now** when you are ready to reload. Dismissing the banner leaves the update available in Settings.

Before a manual refresh through **Update now**, BruFin verifies the new files and compares stored records with the open app. If it pauses, export a backup before closing the app and check other tabs for more recent changes. Keep regular private backups using **Settings → General → Save backup**.

Keep the Home Screen app installed and leave its site data intact. Refreshing the browser demo resets its temporary data.

### Backups and recovery

Use **Settings → General → Save backup** to export your current financial records. On iPhone, select **Save to Files** and choose iCloud Drive or a private folder. If the share sheet is unavailable, check Downloads. The JSON file is unencrypted. Store it privately. Confirm the export in BruFin only after checking that the file exists.

Reminders appear inside BruFin when there are changes. The default interval is seven days. You can choose daily, weekly, every 30 days or off, or postpone a reminder for 24 hours.

**Settings → Data** lists local recovery points. By default BruFin keeps the first non-empty state from up to seven days of use and a copy before importing a backup. Turning off recovery deletes the copies. Keep an exported backup separately in case you lose the device or clear app storage.

## Run on the web

### Requirements

- Node.js 20.19+ or 22.12+ (Vite requirement)
- npm, included with Node.js

### Start the development server

From the repository root:

```bash
npm ci
npm run dev
```

Open the address Vite prints (normally [http://localhost:5173](http://localhost:5173)). The dev server supports hot reload, and its data stays in IndexedDB for that origin.

### Build and preview

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

The static production site is generated in `dist/`. Type checking and the production build are separate steps.

### Serve a portable build

To serve the already compiled `dist/` folder without Vite:

```bash
./run_portable.sh
```

This requires Python 3, serves only on this computer, and does not compile source or hot reload. Run `npm run build` again after changing source.

## Build for Android

### Requirements

- Node.js and npm as above
- JDK 21
- Android SDK Platform 36 and Android SDK Build-Tools installed through Android Studio's SDK Manager
- Android platform tools (`adb`) to install on a connected device

### Debug APK

Set `JAVA_HOME` to JDK 21 and configure the Android SDK in `android/local.properties` or `ANDROID_HOME`. Then sync the web build and compile:

```bash
npm ci
npm run cap:sync
cd android
./gradlew assembleDebug
```

The debug APK is created at `android/app/build/outputs/apk/debug/app-debug.apk`. Install it on a connected device with:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

The debug build uses the `.debug` application ID, so it can coexist with a release install and keeps its own local data. The `build_apk.sh` helper also builds the debug APK, but expects a local JDK at `./jdk/Contents/Home`; use the manual steps if JDK 21 is installed elsewhere.

### Signed release APK

Configure `BRUFIN_RELEASE_KEYSTORE_FILE`, `BRUFIN_RELEASE_KEYSTORE_PASSWORD`, `BRUFIN_RELEASE_KEY_ALIAS`, and `BRUFIN_RELEASE_KEY_PASSWORD` for the private BruFin release key, then run `./gradlew assembleRelease` from `android/`. Keep the keystore and credentials out of Git. The release APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

## Updating BruFin

Save a JSON backup before updating. With recovery enabled, the app also saves a local copy of your existing records on the first launch of a new version, before any edits. Find it under **Settings → Data → Recovery history → Before last update**. The web app checks its update files and saved records before an in-app reload.

### Update the Android app

For an existing BruFin install, download the new APK from the GitHub release and install it **over the current app**. BruFin keeps the same Android application ID and release signing key, so an in-place update preserves the phone's local database and preferences. Do not uninstall BruFin or clear its app storage to update it; Android removes local app data when you uninstall. Keep a JSON backup before a major update as an extra safety copy.

If Android reports a signing-key conflict, check that you downloaded the official release APK. Save a backup before uninstalling or changing phones.

## Development

The frontend keeps presentation and data logic strictly separated: `src/components/` and `src/hooks/` render and own React state, while `src/utils/` is plain TypeScript with no React dependency (so it can be unit-tested).

### Useful commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependency versions from the lockfile |
| `npm run dev` | Run the web development server |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Check local database storage and historical JSON/CSV import |
| `npm run build` | Build the production web assets |
| `npm run preview` | Preview the production web build |
| `npm run cap:sync` | Build web assets and sync them into Android |
| `cd android && ./gradlew assembleDebug` | Compile the Android debug APK |

### Project structure

```text
src/
  components/               React views, forms, modals, and navigation
    DashboardView.tsx         Overview (budget, income, balances, distribution)
    ExpensesView.tsx          Expense list, search/filter, recurring-bill posting
    IncomeView.tsx            Income list and filters
    BalancesView.tsx          Monthly liquid-balance tracking
    CreditCardsView.tsx       Card management and card-linked spending
    InvestmentsView.tsx       Investments + loans + returns calculator (sub-tabs)
    QuickAddModal.tsx         Add/edit transaction form (the + button)
    AddRecurringModal.tsx     Full recurring-bill editor
    SettingsModal.tsx         Tabbed settings (General / Budget / Payment & bills / Data)
    Navbar.tsx                Top bar: month picker, theme, app version
    BottomNav.tsx             Mobile nav with "More" sheet · DesktopNav.tsx
    CategoryIcon.tsx          Icon-name → Lucide component resolver
  hooks/                    Reusable React hooks
    useFinanceData.ts         Finance records, persistence, and mutations
    useTheme.ts               Theme, color palette, and display scale
    useToast.ts               Toast notifications with an optional action
  data/                     Sample dataset used by demo mode
  utils/                    Non-UI logic (no React)
    storage.ts                High-level persistence API over IndexedDB/localStorage
    localDatabase.ts          Low-level IndexedDB schema and transactions
    categories.ts             Built-in categories, icons, and payment methods
    dateUtils.ts              Currency (INR) and calendar formatting
    archiveImport.ts          JSON/CSV historical import parsers
  App.tsx                   Composition root: wires hooks to views
  types.ts                  Shared data models (Transaction, CreditCard, …)
android/                   Capacitor Android project
public/                    App icon and web manifest

```

### Where to make a change

| You want to… | Look at |
| --- | --- |
| Add/change a field on a record | `src/types.ts`, `src/utils/storage.ts`, `src/utils/validateData.ts` |
| Add a new screen | new file in `src/components/`, register it in `src/App.tsx`, add a nav entry in `DesktopNav.tsx` / `BottomNav.tsx` |
| Add a category or icon | `src/utils/categories.ts` and `src/components/CategoryIcon.tsx` |
| Change theme/colors | `src/index.css` design tokens and `src/hooks/useTheme.ts` |

## Releases and continuous integration

GitHub Actions checks the project and builds a debug APK on pushes and pull requests to `main`, and can be started manually from the Actions tab. The workflow runs type checking and the database/archive import tests, builds the web assets, syncs Capacitor, compiles the APK, and uploads `brufin-debug-apk` as a 14-day artifact.

Use `npm run release:prepare -- X.Y.Z` with a higher version to update package metadata, Android version and build number, and website version together. Add the matching release notes and in-app highlights. Run `npm test` before tagging. The release test checks for mismatches, including the GitHub release tag.

Pushing a version tag such as `v0.9.7` runs the release workflow, which builds and publishes a release-signed APK when GitHub Actions is available. To build locally instead, set the four `BRUFIN_RELEASE_*` variables from your private `android/signing/local.env`, then run `./gradlew --no-daemon assembleRelease` from `android/`. The signed APK is written to `android/app/build/outputs/apk/release/app-release.apk`; upload it to the GitHub release page with the matching release notes.

For the Actions workflow, configure these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `BRUFIN_SIGNING_KEYSTORE_BASE64` | Base64-encoded `android/signing/brufin-release.p12` |
| `BRUFIN_SIGNING_STORE_PASSWORD` | `BRUFIN_RELEASE_KEYSTORE_PASSWORD` from your private `android/signing/local.env` |
| `BRUFIN_SIGNING_KEY_ALIAS` | `BRUFIN_RELEASE_KEY_ALIAS` from your private `android/signing/local.env` |
| `BRUFIN_SIGNING_KEY_PASSWORD` | `BRUFIN_RELEASE_KEY_PASSWORD` from your private `android/signing/local.env` |

The signing directory is ignored by Git and should remain private. The release description is written in `.github/release-notes/` for that tag, so users see a feature summary rather than an autogenerated list of source changes.

The signing key changed from the debug key used for v0.4. Before installing the first stable-signed release, export a BruFin JSON backup, uninstall the previous app, install the new APK, and import the backup. Android deletes the app's local data when it is uninstalled. Later releases signed with the same key can update normally.

## Built with

- React 19 and TypeScript
- Vite 8
- Tailwind CSS 4
- Capacitor 8 for Android
- Lucide icons

## License

BruFin is released under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). You may use, modify, and distribute it freely. If you run a modified version as a network service, the AGPL requires you to offer the corresponding source under the same license.
