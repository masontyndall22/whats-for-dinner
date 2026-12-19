#!/usr/bin/env bash
# One-time rename of a fresh copy of the template. Run from the repo root:
#
#   bash scripts/rename.sh "Gym Log" gym-log masontyndall22
#
#   "Gym Log"  display name: header, page title, Home Screen label, notifications
#   gym-log    slug: lower-case letters, digits and dashes. Used for the Worker name (gym-log-api),
#              the database name (gym-log-db), the phone storage prefix and the sw.js cache name.
#   masontyndall22  optional: your GitHub username, used for ALLOWED_ORIGINS (https://<user>.github.io)
#
# Safe to read first: it only swaps the placeholder text "Template App" and "app-template" /
# "REPLACE_ME-" in the files listed below. Nothing else is touched. Run it once.
set -euo pipefail

NAME="${1:-}"; SLUG="${2:-}"; GH_USER="${3:-}"
if [[ -z "$NAME" || -z "$SLUG" ]]; then echo 'Usage: bash scripts/rename.sh "Display Name" slug'; exit 1; fi
if [[ ! "$SLUG" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then echo "Slug must be lower-case letters, digits and dashes."; exit 1; fi
if ! grep -q "Template App" js/config.js; then echo "Already renamed (js/config.js has no 'Template App')."; exit 1; fi

# Escape characters that are special in a sed replacement.
esc() { printf '%s' "$1" | sed -e 's/[\/&|]/\\&/g'; }
N="$(esc "$NAME")"; S="$(esc "$SLUG")"

FILES=(index.html manifest.json sw.js js/config.js APP.md worker/wrangler.toml worker/schema.sql)
for f in "${FILES[@]}"; do
  # sed -i.bak works on both macOS and Linux; the .bak copies are removed right after.
  sed -i.bak -e "s|Template App|$N|g" -e "s|app-template|$S|g" -e "s|REPLACE_ME-|$S-|g" "$f"
  rm -f "$f.bak"
done

if [[ -n "$GH_USER" ]]; then
  # GitHub Pages hosts are always lower-case.
  GH="$(printf '%s' "$GH_USER" | tr '[:upper:]' '[:lower:]')"
  sed -i.bak -e "s|https://REPLACE_ME.github.io|https://$(esc "$GH").github.io|" worker/wrangler.toml
  sed -i.bak -e "s|https://REPLACE_ME.github.io/REPLACE_ME/|https://$(esc "$GH").github.io/$S/|" APP.md
  rm -f worker/wrangler.toml.bak APP.md.bak
fi

echo "Renamed to \"$NAME\" ($SLUG)."
echo "Still to fill in by hand (TEMPLATE.md step 3):"
grep -n "REPLACE_ME" worker/wrangler.toml manifest.json APP.md || true
