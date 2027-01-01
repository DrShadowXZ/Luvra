#!/bin/bash
# Rebuilds the Blood parts of the interface: pulse.wasm and the baked scenes.
# Needs Blood 0.0.29 or newer. Usage: ui/engine/build.sh [scene...]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
(cd "$here/pulse" && blood build . --release --target wasm32-unknown-unknown --emit cdylib -o "$temp/pulse.wasm")
cp "$temp/pulse.wasm" "$here/../shared/pulse.wasm"
(cd "$here/forge" && BLOOD_CPU=native blood build . --release -o "$temp/forge")
for scene in "$@"; do
  "$temp/forge" "$scene" "$temp/$scene.bin"
  gzip -9n < "$temp/$scene.bin" > "$here/../scenes/$scene.bin.gz"
done
