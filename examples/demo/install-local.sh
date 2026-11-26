#!/usr/bin/env bash
# Builds the package, packs it as npm would publish it, and installs that into the demo.
# (A plain symlink would give the package its own copy of React, which breaks hooks.)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
(cd "$root" && npm run build >/dev/null && npm pack --pack-destination "$tmp" >/dev/null)
cd "$here" && npm install --no-save --no-audit --no-fund "$tmp"/sylo-whisper-*.tgz
