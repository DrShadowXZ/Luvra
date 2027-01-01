#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
out=${OUTPUT:-Luvra-$(<Luma.AppDir/VERSION)-x86_64.AppImage}
runtime=${RUNTIME:-launcher/build/runtime}
test "$(stat -c %s "$runtime")" = 1048576
(cd Luma.AppDir && sed 's/ /  /' third-party/inventory.sha256 | sha256sum -c --quiet && test -s third-party/rust-selected.json)
mksquashfs Luma.AppDir "$tmp/data" -comp gzip -noappend -processors 5 -no-progress -all-root -no-xattrs -mkfs-time 0 -all-time 0
python3 tools/launcher/align-runtime.py "$runtime" "$tmp/runtime"
cat "$tmp/runtime" "$tmp/data" > "$out"
chmod +x "$out"
