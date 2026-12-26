#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${GAS_SCRIPT_ID:?Missing GAS_SCRIPT_ID}"
: "${CLASP_CREDENTIALS:?Missing CLASP_CREDENTIALS}"
: "${DEPLOY_MODE:?Missing DEPLOY_MODE}"
[[ "$DEPLOY_MODE" == verify || "$DEPLOY_MODE" == deploy ]] || exit 1
DEPLOY_TARGET="${DEPLOY_TARGET:-head}"
[[ "$DEPLOY_TARGET" == head || "$DEPLOY_TARGET" == versioned ]] || exit 1
if [[ "$DEPLOY_TARGET" == versioned ]]; then
  : "${GAS_DEPLOYMENT_ID:?Missing GAS_DEPLOYMENT_ID for versioned deployment}"
  [[ "$GAS_DEPLOYMENT_ID" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Invalid deployment ID format."; exit 1; }
fi
[[ "$GAS_SCRIPT_ID" =~ ^[A-Za-z0-9_-]+$ ]] || {
  echo 'Invalid script or deployment ID format.'; exit 1;
}

repo="$PWD"
# Refuse stale artifacts before preparing OAuth credentials or connecting to Google.
node "$repo/scripts/build-apps-script.js" --check
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export HOME="$work/home"
mkdir -p "$HOME" "$work/desired" "$work/head" "$work/live" "$work/check"
# The login file is written only in the temporary home, never in the checkout.
printf '%s' "$CLASP_CREDENTIALS" > "$HOME/.clasprc.json"
unset CLASP_CREDENTIALS
python3 - "$HOME/.clasprc.json" <<'PY'
import json, sys
try:
    token = json.load(open(sys.argv[1]))["tokens"]["finance-ci"]
    assert token["refresh_token"] and token["client_id"] and token["client_secret"]
except (ValueError, KeyError, TypeError, AssertionError):
    sys.exit("Invalid credentials: expected clasp 3.x finance-ci login with refresh token.")
PY

# Suppress raw clasp output/errors (may contain IDs, URLs or private data).
clasp_safe() {
  local label="$1"
  shift
  local -a format=(--json)
  # Push does not need machine-readable output. Keep the regular CLI path.
  if [[ "$1" == push ]]; then format=(); fi
  if ! clasp --user finance-ci "${format[@]}" "$@" > "$work/output.json" 2> "$work/error.log"; then
    echo "::error::Clasp failed during $label."
    # Do not print raw CLI output, since it may contain OAuth values or source.
    # Emit only fixed diagnostic categories and an optional numeric source line.
    python3 - "$work/error.log" "$work/output.json" <<'PY'
import pathlib, re, sys
msg = "\n".join(pathlib.Path(p).read_text(errors="replace") for p in sys.argv[1:]).lower()
if re.search(r'insufficient (authentication )?scope|insufficientpermissions|access.token.scope.insufficient', msg):
    print("Diagnostic: OAuth token lacks required write scope.")
elif re.search(r'permission.denied|forbidden|not authorized|does not have permission|access denied|caller does not have permission', msg):
    print("Diagnostic: Google denied project write access.")
elif re.search(r'invalid.grant|unauthenticated|invalid.credentials|token has been expired|401', msg):
    print("Diagnostic: OAuth authorization expired or invalid.")
elif re.search(r'syntax.error|syntaxerror|parse error|unexpected token', msg):
    print("Diagnostic: Apps Script rejected the source syntax.")
    line = re.search(r'\bline\s*[:=]?\s*(\d{1,5})\b', msg)
    if line: print("Source line: " + line.group(1))
elif re.search(r'path.traversal|escapes project|security.error|symlink|outside.*root', msg):
    print("Diagnostic: clasp blocked a local project path.")
elif re.search(r'manifest|appsscript\.json', msg):
    print("Diagnostic: manifest or source inventory was rejected.")
elif re.search(r'unknown option|unrecognized option|unknown command', msg):
    print("Diagnostic: clasp command or option rejected.")
elif re.search(r'no files|no local files|no source files', msg):
    print("Diagnostic: clasp found no uploadable files.")
elif re.search(r'quota|rate.limit|resource.exhausted|429', msg):
    print("Diagnostic: Google API quota or rate limit.")
elif re.search(r'invalid.argument|bad request|400', msg):
    print("Diagnostic: Google rejected the request (invalid argument).")
elif re.search(r'not found|404', msg):
    print("Diagnostic: Google project or resource not found.")
elif re.search(r'etimedout|econnreset|enotfound|network|temporarily unavailable', msg):
    print("Diagnostic: transient network or service failure.")
else:
    print("Diagnostic: unclassified clasp failure (details withheld for security).")
    # Only fixed, allowlisted diagnostic terms, never arbitrary output or IDs.
    terms = set(re.findall(r"[a-z_]+", msg))
    allowed = ("error", "failed", "invalid", "request", "response", "project", "script", "file", "files", "local", "remote", "root", "directory", "path", "permission", "authentication", "authorization", "scope", "token", "manifest", "syntax", "server", "api", "push", "force", "unknown", "internal", "empty", "unsupported", "cannot", "undefined", "typeerror", "referenceerror", "enoent", "eacces", "gaxioserror", "aborted", "conflict", "disabled", "not", "allowed", "denied", "content", "json", "timeout")
    print("Diagnostic markers: " + ", ".join(t for t in allowed if t in terms))
    print("CLI output lengths: " + ", ".join(str(pathlib.Path(p).stat().st_size) for p in sys.argv[1:]))
PY
    exit 1
  fi
}

cp "$repo/Code.gs" "$repo/Index.html" "$repo/appsscript.json" "$work/desired/"
node --check < "$work/desired/Code.gs"
python3 -m json.tool "$work/desired/appsscript.json" > /dev/null
python3 - "$work/desired/.clasp.json" <<'PY'
import json, os, sys
with open(sys.argv[1], "w") as f:
    json.dump({"scriptId": os.environ["GAS_SCRIPT_ID"], "rootDir": "."}, f)
PY

# Require an existing versioned deployment belonging to this exact project.
get_version() {
  clasp_safe 'list deployments' list-deployments "$GAS_SCRIPT_ID"
  python3 - "$work/output.json" <<'PY'
import json, os, sys
items = json.load(open(sys.argv[1]))
matches = [x for x in items if x.get("deploymentId") == os.environ["GAS_DEPLOYMENT_ID"]]
if len(matches) != 1 or not isinstance(matches[0].get("versionNumber"), int) or matches[0]["versionNumber"] < 1:
    sys.exit("Target is not an existing versioned deployment of the specified project.")
print(matches[0]["versionNumber"])
PY
}

cd "$work/desired"
if [[ "$DEPLOY_TARGET" == versioned ]]; then
  old_version="$(get_version)"
  echo "Existing deployment version: $old_version"
fi
cd "$work/head"
clasp_safe 'read current project' clone-script "$GAS_SCRIPT_ID"
if [[ "$DEPLOY_TARGET" == versioned ]]; then
  cd "$work/live"
  clasp_safe 'read deployed version' clone-script "$GAS_SCRIPT_ID" "$old_version"
else
  # With no published version as baseline, only overwrite HEAD if it equals
  # the desired source or a known previous GitHub commit. Fail closed otherwise.
  baseline="${HEAD_BASELINE:-}"
  if [[ -n "$baseline" ]]; then
    [[ "$baseline" =~ ^[0-9a-fA-F]{40}$ ]] &&
      git -C "$repo" merge-base --is-ancestor "$baseline" HEAD || {
        echo 'Baseline must be a full ancestor GitHub commit SHA.'; exit 1;
      }
    for file in Code.gs Index.html appsscript.json; do
      git -C "$repo" show "$baseline:$file" > "$work/live/$file"
    done
  else
    cp "$work/desired/"{Code.gs,Index.html,appsscript.json} "$work/live/"
  fi
fi

# Clasp pulls .gs files as .js. Compare logical names, normalizing line endings,
# trailing newlines, and manifest JSON key ordering; never print source or IDs.
cat > "$work/compare.py" <<'PY'
import json, pathlib, sys
def snapshot(root):
    result = {}
    for p in pathlib.Path(root).rglob("*"):
        if not p.is_file() or p.name == ".clasp.json":
            continue
        key = p.relative_to(root).as_posix()
        if p.suffix == ".js":
            key = key[:-3] + ".gs"
        if key in result:
            sys.exit("Duplicate logical Apps Script filename.")
        value = p.read_text(encoding="utf-8").rstrip("\n")
        result[key] = json.loads(value) if key == "appsscript.json" else value
    return result
mode, kind, target, head_dir, live_dir = sys.argv[1:]
desired, head, live = map(snapshot, (target, head_dir, live_dir))
expected = {"Code.gs", "Index.html", "appsscript.json"}
if any(set(s) != expected for s in (desired, head, live)):
    sys.exit("File inventory differs: refusing to overwrite remote-only or unexpected files.")
if any(s["appsscript.json"] != desired["appsscript.json"] for s in (head, live)):
    sys.exit("Manifest differs: reconcile permissions/settings manually before deployment.")
if head != live and head != desired:
    sys.exit("Remote HEAD differs from the safe baseline and GitHub. Back up and reconcile editor changes before deployment.")
if kind == "head" and mode != "post":
    live = head
if mode == "verify":
    print("Read-only checks passed. Repository matches " + ("remote HEAD" if kind == "head" else "live version") + ": " + ("yes" if desired == live else "no"))
elif mode == "post" and (desired != head or desired != live):
    sys.exit("Post-deployment content does not match GitHub.")
elif mode == "compare":
    print("yes" if desired == live else "no")
PY
python3 "$work/compare.py" "$DEPLOY_MODE" "$DEPLOY_TARGET" "$work/desired" "$work/head" "$work/live"
if [[ "$DEPLOY_MODE" == verify ]]; then
  echo 'Verification completed without changing Apps Script.'
  exit 0
fi

# An identical deployed version needs no new version. Check head consistency too.
same="$(python3 "$work/compare.py" compare "$DEPLOY_TARGET" "$work/desired" "$work/head" "$work/live")"
if [[ "$same" == yes ]]; then
  echo 'Target already matches GitHub; no upload or version created.'
  exit 0
fi

cd "$work/desired"
clasp_safe 'push project source' push --force
cd "$work/check"
clasp_safe 'verify uploaded source' clone-script "$GAS_SCRIPT_ID"
# Both arguments intentionally use the fresh HEAD to ensure push completed.
python3 "$work/compare.py" post "$DEPLOY_TARGET" "$work/desired" "$work/check" "$work/check"
if [[ "$DEPLOY_TARGET" == head ]]; then
  echo "Verified HEAD upload: source matches GitHub; existing /dev URL is unchanged."
  exit 0
fi
cd "$work/desired"
# Check that no other operator changed the live deployment during the push.
[[ "$(get_version)" == "$old_version" ]] || { echo 'Deployment changed concurrently; stopping.'; exit 1; }
clasp_safe 'update existing deployment' update-deployment "$GAS_DEPLOYMENT_ID" --description "GitHub ${GITHUB_SHA:0:12}"
new_version="$(get_version)"
[[ "$new_version" -gt "$old_version" ]] || { echo 'Expected a newer deployment version.'; exit 1; }
mkdir "$work/new-live"
cd "$work/new-live"
clasp_safe 'verify deployed source' clone-script "$GAS_SCRIPT_ID" "$new_version"
python3 "$work/compare.py" post "$DEPLOY_TARGET" "$work/desired" "$work/check" "$work/new-live"
echo "Verified existing deployment: version $old_version -> $new_version; deployed files match GitHub."
