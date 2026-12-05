#!/bin/bash
# Rebuild Vue site when site-src HEAD changes. Safe for shared public_html (keeps /office).
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"

HEAD="$(git rev-parse HEAD 2>/dev/null || true)"
if [ -z "$HEAD" ]; then
  echo "Not a git repo: $DIR"
  exit 1
fi

if [ -f .last-build ] && [ "$(cat .last-build)" = "$HEAD" ] && [ -f dist/index.html ]; then
  echo "Already built for $HEAD"
  exit 0
fi

export PATH="/opt/alt/alt-nodejs20/root/usr/bin:/opt/alt/alt-nodejs18/root/usr/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -1)/bin:$PATH"

echo "Building aredu-site at $HEAD"
npm ci
npm run build

if [ ! -f dist/index.html ]; then
  echo "Build failed: dist/index.html missing"
  exit 1
fi

echo "$HEAD" > .last-build
echo "Build OK"
