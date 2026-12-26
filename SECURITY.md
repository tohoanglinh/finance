# Finance — security and privacy review

Scope: source and deployment configuration, tested with synthetic records; no access to the real spreadsheet, credential values, live sharing settings, or provider retention settings.

## Data integrity checker

Open **Cài đặt → Kiểm tra tính toàn vẹn dữ liệu → Kiểm tra dữ liệu**. The checker reads the existing eight application tables (including CauHinh), without creating, repairing, deleting, or modifying any sheets. It reports locations and categories, not cell values, record IDs, financial amounts, formula text, or keys. It validates headers, required record fields, duplicate IDs, duplicate salary months and spending categories, ambiguous budget/period rows, overselling, config validity, and existing formulas. The temporary Google Finance formula sheet is intentionally excluded. Existing formulas may be intentional: examine warnings before changing anything. A report is not an audit of financial correctness or legal tax compliance.

The checker scans up to 10,000 data rows in each sheet, reports incomplete scans, and displays up to 200 findings with total counts. It shares the application lock with writers, but cannot block independent manual Google Sheets edits. Results are held in the current page only, are not sent to AI, and reflect the time of the scan.

## Security controls and changes

- Preserve the manifest's existing owner-only web application access (`MYSELF`) and deployment identity (`USER_DEPLOYING`). Verify the actual deployed application's access setting and Google Sheet sharing separately; do not enable anonymous or public access.
- API keys remain in Script Properties, deployment OAuth credentials in GitHub Actions Secrets. Local credential/config files are ignored by Git. The existing workflow stages credentials in a protected temporary directory and removes it after execution. No secret values are included in this review.
- Block new strings starting with an equals sign (including leading whitespace) from user data writes, including batch and config writes; ordinary negative numbers and text containing an equals sign elsewhere remain supported. The legitimate Google Finance formulas are constructed only from validated sources. Existing spreadsheet formulas are reported, never removed.
- Reject unsupported record entities/config keys and avoid returning unknown config entries to the frontend. Data entered in supported fields still reaches the owner’s app.
- AI provider requests use fixed HTTPS destinations, with redirects disabled. Network failures and HTTP errors return sanitized messages instead of raw provider bodies or transport errors. If a provider echoes the configured key in its output, it is redacted.
- AI is optional and only called when requested. Analysis/chat include aggregate finance amounts and may include expense names; chat may send up to twelve messages. Simulation sends scenario text and summarized results. Do not enter passwords, API keys, account identifiers, or other sensitive identifiers. Deleting local chat or refreshing the page does not delete provider-side data. Review your configured provider's account retention settings separately.
- Client HTML escapes user-controlled data and AI text, and no new OAuth scopes are introduced. Direct spreadsheet editors and Apps Script project editors remain trusted; they can change data/code and may have access to sensitive credentials. Do not grant editor access to anyone who should not have this access.

## Verification and limitations

Regression tests exercise malicious-looking text using synthetic fixtures, redacted provider failures, scan caps, correct row references, no-write behavior and malformed input. This is a source review, not a live penetration test or an attestation about third-party retention, account access, or historical GitHub secrets. No backups, export, change history, or recovery workflows were added.
