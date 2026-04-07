#!/usr/bin/env bash
set -euo pipefail

# Get project root (parent of scripts directory)
cd "$(dirname "$0")/.."

LOGO_SOURCE="docs/logo.png"

if [ ! -f "$LOGO_SOURCE" ]; then
  echo "Error: Logo not found at $LOGO_SOURCE"
  exit 1
fi

echo "Updating logo from $LOGO_SOURCE..."

# Copy to public folder for web assets
cp "$LOGO_SOURCE" public/logo.png
echo "✓ Copied to public/logo.png"

# Generate all Tauri native app icons
if command -v npm &> /dev/null; then
  npm run tauri icon "$LOGO_SOURCE"
  echo "✓ Generated Tauri native icons"
else
  echo "✗ npm not found. Install Node.js to regenerate Tauri icons."
  exit 1
fi

echo ""
echo "Logo update complete!"
