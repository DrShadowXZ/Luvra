#!/bin/bash
set -euo pipefail
# Pass an isolated Flatpak user directory and a fresh staging directory.
root=$(realpath "$1")
stage=$(realpath -m "$2")
mkdir -p "$stage"
python3 "$(dirname "$0")/audit.py" "$root" "$stage"
python3 "$(dirname "$0")/check_nested.py" "$root" "$stage"
python3 "$(dirname "$0")/check_nested.py" "$root" "$stage"
for src in "$root"/runtime/{org.openrgb.OpenRGB,org.openrgb.OpenRGB.Plugin.Effects,org.openrgb.OpenRGB.Plugin.VisualMap,io.github.wiiznokes.fan_control}.Sources/*/*/active/files; do
  id=${src#"$root/runtime/"}; id=${id%%/*}
  tar -C "$src" --zstd -cf "$stage/$id.tar.zst" .
done
for f in "$(dirname "$0")"/../../Luma.AppDir/third-party/*/manifest.json; do
  cp "$f" "$stage/$(basename "$(dirname "$f")").manifest.json"
done
(cd "$stage"; sha256sum *.tar.zst *.json > SHA256SUMS)
