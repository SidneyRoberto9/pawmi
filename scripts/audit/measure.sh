#!/bin/sh
# Roda no sid-pc: instala o build atual no GNOME headless do sid e roda measure-sid.sh lá. Uso: measure.sh A|B|C
set -e
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../.."
rm -rf dist
npm run build >/dev/null
H=.cache/sid-battery-headless
ext=$H/data/gnome-shell/extensions/sid-battery@sidneyroberto9.github.io
out=dist/src/extension
code=$(cd dist/src && ls core/*.js extension/*.js | grep -v -e '^extension/extension.js$' -e '^extension/probe.js$')
ssh sid "rm -rf $ext && mkdir -p $ext/build-1"
scp -q $out/metadata.json $out/extension.js $out/stylesheet.css "sid:$ext/"
tar -C dist/src -cf - $code | ssh sid "tar -C $ext/build-1 -xf -"
scp -q "$here/measure-sid.sh" "sid:$H/measure-sid.sh"
ssh sid "IDLE=${IDLE:-300} sh $H/measure-sid.sh $1 2>/dev/null"
