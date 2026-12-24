#!/usr/bin/env bash
# Fetches everything the art scripts need into .tools (about 2 GB). Linux x86-64 with Python 3.13, Node, npm and git.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .tools

python3.13 -m venv .tools/venv
.tools/venv/bin/pip install --quiet -r requirements.txt

if [ ! -d .tools/makehuman ]; then
  git clone --quiet --filter=blob:none --no-checkout https://github.com/makehumancommunity/makehuman .tools/makehuman
  data=/makehuman/data
  shapes=()
  for s in macrodetails torso measure stomach neck head forehead ears eyes nose cheek mouth chin expression/units/asian; do shapes+=("$data/targets/$s/*"); done
  git -C .tools/makehuman sparse-checkout set --no-cone '/LICENSE*' "$data/3dobjs/base.obj" "$data/rigs/*" "${shapes[@]}"
  git -C .tools/makehuman checkout --quiet a8bc2d54ff0ac92e78ff71431b1023eda42bf482
fi

packages=.tools/packages
mkdir -p "$packages"
for p in $(.tools/venv/bin/python fonts.py); do
  name=${p#@fontsource/}; name=${name%@*}
  [ -d "$packages/$name" ] && continue
  tgz=$(cd "$packages" && npm pack --silent "$p")
  mkdir "$packages/$name" && tar xzf "$packages/$tgz" -C "$packages/$name" --strip-components=1
done
.tools/venv/bin/python fonts.py "$packages"

npx --yes tsx tracks.ts > .tools/tracks.json
