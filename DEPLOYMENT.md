# Deploy finance to the existing Google Apps Script web app

This workflow changes only the source of the selected Apps Script project and updates
its existing versioned deployment. It does not create a project, deployment,
spreadsheet, or change Script Properties. The app manifest is preserved exactly.
No Google credentials or IDs belong in GitHub source code or chat.

## One-time setup

1. In Apps Script, open the **existing** project. Under Project Settings copy the
   Script ID; under Deploy > Manage deployments, select the active web app with
   the URL you already use, copy its Deployment ID and note its current version.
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
   - `GAS_DEPLOYMENT_ID`: existing deployed web app's Deployment ID, not the full URL.
   Clear the clipboard afterwards (`printf '' | pbcopy`).
7. In GitHub Actions > Deploy Apps Script > Run workflow, select master and
   **verify**. This is a read-only preflight; review the logs. If it reports
   differences between the GitHub and live source, compare privately before proceeding.
   If there are remote-only files, unpublished edits, or differing manifests,
   the job stops rather than overwriting them.
8. Run the workflow with **deploy** to update the same deployment, if needed.
   Open your original /exec URL while signed in, confirm the finance dashboard
   loads and existing transactions/balances are present, and check the Script
   Properties in Project Settings without sharing any values. If the deployed
   source already matches GitHub, no new version is created.
9. Only after verification, add repository Actions variable
   `GAS_AUTO_DEPLOY` with value `true` in the Variables tab. Future changes
   to the tracked Apps Script files on master will deploy automatically.

## Operations

Treat GitHub master as the source of truth; avoid editing Apps Script directly.
The workflow refuses to overwrite unexpected files, differing manifests, and
unpublished remote code unless that code already matches GitHub. If you
intentionally add source files or change the manifest, adapt/review the
deployment checks first. Google Apps Script's push is a whole-project write,
not an atomic edit. No runtime spreadsheet data is accessed by the workflow.
Keep the existing script project and deployment; do not create or archive a
deployment. To roll back, disable GAS_AUTO_DEPLOY and use Deploy > Manage
deployments > Edit to select the earlier version on the same deployment. Reconcile
GitHub and the editor head before re-enabling automatic deployment. A failed run
may leave new source in the editor without changing the live version; review
before retrying. OAuth tokens may need renewed authorization; never commit them.
