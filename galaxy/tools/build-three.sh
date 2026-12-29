#!/bin/sh
# Rebuilds js/three.js: only the parts of three.js (MIT licence) that this app uses,
# as one plain script, so that the app also runs offline by double-clicking index.html.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
cd "$work"
npm init -y >/dev/null
npm install --silent esbuild@0 three@0.187.0
names=$(cat "$here"/js/main.js "$here"/js/system.js "$here"/js/milkyway.js | grep -o 'THREE\.[A-Z][A-Za-z0-9]*' | cut -d. -f2 | sort -u | paste -sd, -)
echo "export { $names } from 'three';" > in.js
npx esbuild in.js --bundle --minify --format=iife --global-name=THREE --target=es2020 --banner:js='/*! Parts of three.js 0.187.0, Copyright 2010-2026 three.js authors, MIT licence, https://github.com/mrdoob/three.js/blob/dev/LICENSE */' --outfile="$here/js/three.js"
rm -rf "$work"
