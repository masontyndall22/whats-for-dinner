#!/usr/bin/env bash
# Pull shared-shell improvements from the template into this app.
#
#   bash scripts/pull-shell.sh            # 1. look: lists shell files that differ from the template
#   bash scripts/pull-shell.sh --diff     # 2. read: shows the exact changes
#   bash scripts/pull-shell.sh --apply    # 3. take: copies the template's versions in (no commit)
#
# Only files listed in scripts/shell-files.txt are touched; app files (config.js, state.js, pages you
# wrote, wrangler.toml, schema.sql...) never are. Nothing is committed: review with `git diff`, test,
# then commit. To undo before committing: git checkout HEAD -- <file>
#
# One-time setup (the script does it for you if missing):
#   git remote add template https://github.com/masontyndall22/app-template.git
set -euo pipefail

TEMPLATE_URL="${TEMPLATE_URL:-https://github.com/masontyndall22/app-template.git}"
MODE="${1:-}"

if ! git remote get-url template >/dev/null 2>&1; then
  echo "Adding git remote 'template' -> $TEMPLATE_URL"
  git remote add template "$TEMPLATE_URL"
fi
git fetch --quiet template main

# Read the file list from the TEMPLATE's copy, so newly added shell files are included too.
# (a while-read loop rather than mapfile, so it also runs on macOS's built-in bash 3.2)
FILES=()
while IFS= read -r line; do FILES+=("$line"); done < <(git show template/main:scripts/shell-files.txt | sed -e 's/#.*//' -e 's/[[:space:]]*$//' | grep -v '^$')

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
CHANGED=()
for f in "${FILES[@]}"; do
  if ! git cat-file -e "template/main:$f" 2>/dev/null; then continue; fi
  mkdir -p "$TMP/$(dirname "$f")"
  git show "template/main:$f" > "$TMP/$f"
  if [[ ! -f "$f" ]] || ! cmp -s "$TMP/$f" "$f"; then CHANGED+=("$f"); fi
done

if [[ -z "${CHANGED[*]:-}" ]]; then echo "Shell files already match the template. Nothing to do."; exit 0; fi

echo "Shell files that differ from the template:"
printf '  %s\n' "${CHANGED[@]}"

case "$MODE" in
  --diff)
    for f in "${CHANGED[@]}"; do
      echo; echo "===== $f  (- this app, + template)"
      if [[ -f "$f" ]]; then diff -u "$f" "$TMP/$f" || true; else echo "(new file)"; fi
    done ;;
  --apply)
    git checkout template/main -- "${CHANGED[@]}"
    git reset --quiet -- "${CHANGED[@]}"   # leave them unstaged so `git diff` shows the change
    echo
    echo "Copied in. Next:"
    echo "  1. git diff                       # read what changed"
    echo "  2. Check TEMPLATE.md > Shell changelog for new config values or migrations"
    echo "  3. Bump VERSION in sw.js, test locally, then commit and push"
    echo "  4. If worker/src/ changed: cd worker && npx wrangler deploy" ;;
  *)
    echo
    echo "Run with --diff to see the changes, or --apply to copy them in." ;;
esac
