# Deploy finance to the existing Google Apps Script web app

By default this workflow updates HEAD source for the existing test deployment (/dev)
using clasp push. Optional manual versioned mode updates the existing /exec deployment.
It does not create a project, deployment,
spreadsheet, or change Script Properties. The app manifest is preserved exactly.
No Google credentials or IDs belong in GitHub source code or chat.

## One-time setup

1. In Apps Script, open the **existing** project. Under Project Settings copy the
   Script ID. For optional versioned /exec mode only, copy the existing active
   web app's Deployment ID under Deploy > Manage deployments.
   Back up the spreadsheet and any unpublished editor changes privately.
2. Enable the Apps Script API at https://script.google.com/home/usersettings.
3. Install Node.js 22 or newer and run
   `npm install -g @google/clasp@3.4.1` locally.
4. In Google Cloud Console create a separate OAuth client project: enable the
   Google Apps Script API, configure the OAuth consent screen, and create a
   Desktop application OAuth client. Download its JSON outside the repository.
   For a personal external app, Testing status can expire refresh tokens after
   seven days; review Google's publishing requirements before switching to
   Production. Internal Workspace apps may use Internal audience if eligible.
   The default clasp OAuth client is scheduled to be disabled March 1, 2027,
   so your own client is recommended. See https://github.com/google/clasp#bring-your-own-projectcredentials.
   Run `clasp login --user finance-ci --creds /path/to/client-secret.json`
   and authorize as the existing deployment owner.
5. Run the following on your Mac to copy only the named login's credentials to
   your clipboard, without printing them. Do not paste them into chat.

   ```sh
   node -e 'const fs=require("fs"),p=require("os").homedir()+"/.clasprc.json";const t=JSON.parse(fs.readFileSync(p,"utf8")).tokens["finance-ci"];if(!t?.refresh_token)process.exit(1);process.stdout.write(JSON.stringify({tokens:{"finance-ci":t}}))' | pbcopy
   ```

6. In https://github.com/tohoanglinh/finance/settings/secrets/actions add these
   repository secrets:
   - `CLASP_CREDENTIALS`: paste the clipboard content from step 5.
   - `GAS_SCRIPT_ID`: existing project's Script ID, not the spreadsheet ID.
   - `GAS_DEPLOYMENT_ID` (optional; versioned mode only): existing /exec deployment ID,
     not the test/HEAD deployment ID or full URL.
   Clear the clipboard afterwards (`printf '' | pbcopy`).
7. In GitHub Actions > Deploy Apps Script > Run workflow, select master and
   **verify** and target **head**. This read-only preflight checks source inventory,
   manifest, authorization and HEAD equality. If HEAD differs, reconcile privately:
   back up editor changes and commit them to GitHub, or supply a full ancestor commit
   SHA in the optional baseline field if its source exactly matches remote HEAD.
   Remote-only files, unknown edits and differing manifests stop the job.
8. Run **deploy**, target **head**, with the same verified baseline if needed.
   Open your original /dev URL while signed in, confirm the finance dashboard
   loads and existing transactions/balances are present, and check Script Properties
   privately. If HEAD already matches GitHub, nothing is uploaded.
   For optional /exec updates, manually select target **versioned** instead; run
   verify before deploy and configure GAS_DEPLOYMENT_ID.
9. Only after verification, add repository Actions variable
   `GAS_AUTO_DEPLOY` with value `true` in the Variables tab. Future changes
   to the tracked Apps Script files on master will push to HEAD automatically.
   The previous master commit is the safe baseline. Before activation, relevant pushes run read-only verification instead.
   Changes to workflow files alone trigger checks but cannot upload different source. If a run was missed or failed, manually verify/deploy
   with the last known matching ancestor SHA before resuming.

## Build before deployment

The editable source is in `src/`; root `Code.gs` and `Index.html` are generated, committed outputs. Run `node scripts/build-apps-script.js` after source changes, then `node --test tests/*.test.js` and commit the source and outputs together. CI runs `node scripts/build-apps-script.js --check` and rejects stale generated files before Google authorization. Only the same three root Apps Script files are staged for clasp; `src/`, tests, scripts and documentation are never uploaded. Local clasp uses `.claspignore` as an additional safeguard. Prefer the guarded GitHub workflow over direct local push. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Operations

Treat GitHub master as the source of truth; avoid editing Apps Script directly.
The workflow refuses to overwrite unexpected files, differing manifests, and
remote code unless that code matches GitHub or the safe baseline (the previous
master revision for automatic HEAD pushes, an explicit ancestor SHA for manual
HEAD runs, or the deployed version for versioned mode). If you
intentionally add source files or change the manifest, adapt/review the
deployment checks first. Google Apps Script's push is a whole-project write,
not an atomic edit. No runtime spreadsheet data is accessed by the workflow.
Keep the existing script project and deployment; do not create or archive a
deployment. To roll back HEAD, revert the relevant source commit on GitHub and
verify/deploy using the current remote HEAD's matching commit as baseline if needed.
For /exec rollback, disable GAS_AUTO_DEPLOY and use Deploy > Manage deployments >
Edit to select the earlier version on the same deployment. Reconcile GitHub and
editor HEAD before re-enabling automatic deployment. A failed run
may leave new source in the editor without changing the live version; review
before retrying. OAuth tokens may need renewed authorization; never commit them.
