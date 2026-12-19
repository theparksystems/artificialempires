#!/bin/sh
# Artificial Empire launcher for Mac and Linux. Node 18+ is the only
# requirement. No npm install, nothing downloaded, Ollama optional.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Artificial Empire needs Node. Install the LTS from https://nodejs.org and run this again."
  echo "Ollama is optional: without it the built in governors play the full game."
  exit 1
fi
MAJOR=$(node --version | sed 's/^v//; s/\..*//')
if [ "$MAJOR" -lt 18 ] 2>/dev/null; then
  echo "Your Node is version $MAJOR. Artificial Empire needs 18 or newer: https://nodejs.org"
  exit 1
fi
if [ ! -f empire.js ]; then
  echo "empire.js is missing. Keep the whole artificial-empire folder together."
  exit 1
fi
echo "ARTIFICIAL EMPIRE at http://127.0.0.1:${CIV_PORT:-8768}  (Ctrl+C stops it)"
exec node empire.js
