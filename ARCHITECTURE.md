# Finance source architecture

The source is organized by feature. The deployed app remains a three-file Google Apps Script project: `Code.gs`, `Index.html`, and `appsscript.json`. The manifest remains hand-maintained; the first two are generated and must not be edited directly.

## Where to edit

| Area | Server (`src/backend/`) | Browser (`src/frontend/`) |
| --- | --- | --- |
| Data model, Sheets and records | schema, spreadsheet, record-operations, validation | forms |
| API and startup | api, dashboard | core, navigation, render, startup |
| Savings | dates, savings, dashboard | savings-table, savings-details, savings-ladder, payment-schedule |
| Spending and budgets | record-operations (updateSpend_), simulation (effectiveBudget_), dashboard | spending |
| Investments and prices | portfolio, prices, fund-nav | investments |
| Salary and configuration | salary, configuration | salary, salary-details, configuration |
| AI analysis and simulation | ai-analysis, ai-chat, simulation | ai-analysis, ai-chat, ai-simulation |
| Dashboard and income | dashboard | dashboard, incoming-income |
| Layout and styling | — | index.template.html, styles.css |

Names above without extensions are JavaScript files. The server modules use Apps Script's existing global functions; frontend modules use the existing classic script scope. They are intentionally not ES modules: Apps Script and browser event hooks depend on those global names and initialization order. No framework or runtime dependency was added.

## Build, test and deploy

```sh
node scripts/build-apps-script.js
node scripts/build-apps-script.js --check
node --test tests/*.test.js
```

The deterministic build uses `src/build-layout.json` to concatenate source files in an explicit order and insert CSS and JavaScript into the HTML template. If adding, moving or removing a source file, update the layout as well. Unexpected or missing files and duplicate entries are rejected. The build does not fetch dependencies, access Google, or modify any financial data.

The output is tracked to preserve compatibility with existing Apps Script projects, rollback commits and deployment safety checks. Always commit both the editable sources and generated output. CI refuses to deploy when generated files are stale. The GitHub Actions deployment stages only the three previously allowed app files, and checks the remote snapshot against the desired output or a known baseline. No direct editor changes are needed.

Phase 2 deliberately preserves the existing algorithms, shared global scope, markup, styles, sheet schema and Script Properties. Future functional changes can be made within the relevant modules and covered by regression tests. Consolidating duplicated browser/server business rules or changing financial calculations is a separate behavioral change and requires additional tests.


## Client rendering and responsiveness

The client receives the existing full bootstrap snapshot (no new requests or persistent cache), renders only the selected tab, and invalidates other rendered tabs when the snapshot changes. Spending writes invalidate the Dashboard and Savings views without rebuilding hidden DOM. Currency and number formatters are reused; spending lookups index the current array reference and are rebuilt on data replacement. Investment history is filtered/paginated locally; the portfolio uses all records. The scroll-region observer enhances newly added nodes rather than scanning the entire document on every mutation.

## Browser UI smoke test

The pull-request workflow also runs a Chromium smoke test using synthetic financial data and an in-memory Apps Script API stub. It checks all seven pages at 360, 390, 768 and 1440 px, keyboard-reachable table regions, navigation, form labels and cancellation, and spending save/edit/clear. Nothing connects to Google or writes real data. For local execution with Node 22:

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.62.1
npx playwright install chromium
node tests/ui-smoke.js
```

Set `CHROMIUM_PATH` if using a locally installed Chromium binary, and `UI_SCREENSHOTS` to a local directory to save synthetic screenshots. Browser test tooling is a development dependency only, not included in the Apps Script application or deployment.
