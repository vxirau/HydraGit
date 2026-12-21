#!/usr/bin/env bash
# Builds HydraGit, signs it, and installs it into /Applications.
#
# macOS remembers folder approvals per signing identity. An ad-hoc signature is
# different for every build, so each update would ask for access all over again.
set -euo pipefail

cd "$(dirname "$0")/.."

app=/Applications/HydraGit.app
built=src-tauri/target/release/bundle/macos/HydraGit.app

if pgrep -f "^$app/Contents/MacOS" >/dev/null; then
  echo "Quit HydraGit first, then run this again."
  exit 1
fi

identity=${APPLE_SIGNING_IDENTITY:-}
for kind in "Developer ID Application" "Apple Development"; do
  if [ -z "$identity" ]; then
    identity=$(security find-identity -v -p codesigning | sed -n "s/.*\"\($kind: .*\)\"/\1/p" | head -1)
  fi
done
if [ -n "$identity" ]; then
  echo "Signing as $identity"
  export APPLE_SIGNING_IDENTITY="$identity"
else
  echo "No signing certificate found: macOS will ask for folder access after every update."
fi

npx tauri build --bundles app
codesign --verify --deep --strict "$built"

if [ -d "$app" ]; then
  backup="$HOME/Library/Application Support/HydraGit Backups/$(date +%Y-%m-%d-%H%M%S)"
  mkdir -p "$backup"
  mv "$app" "$backup/HydraGit.app"
  echo "The previous version is in $backup"
fi
ditto "$built" "$app"
echo "Installed $(defaults read "$app/Contents/Info" CFBundleShortVersionString)"
