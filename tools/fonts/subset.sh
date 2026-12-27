#!/usr/bin/env bash
# Rebuilds apps/web/public/fonts from the full files. Only needed to change characters or weights.
# Needs Python with fonttools and brotli. The licence allows subsets and reserves no font name.
set -euo pipefail
cd "$(dirname "$0")/../.."
src=design/prototypes/b/fonts
out=apps/web/public/fonts
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
chars='U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+202F,U+20AC,U+2212'
make_font() { # name, lightest, heaviest
  fonttools varLib.instancer "$src/$1.woff2" "wght=$2:$3" -o "$tmp/$1.ttf" --quiet
  pyftsubset "$tmp/$1.ttf" --unicodes="$chars" --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk,tnum,lnum' \
    --flavor=woff2 --output-file="$out/$1.woff2"
}
make_font sofia-sans 500 700
make_font sofia-sans-extra-condensed 700 850
cp "$src/OFL.txt" "$out/OFL.txt"
