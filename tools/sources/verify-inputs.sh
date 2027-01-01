#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root=${FLATPAK_ROOT:-/var/lib/flatpak}
while read -r path rev; do
  case "$path" in
    app/*|runtime/*)
      actual=$(basename "$(realpath "$root/$path")")
      if [[ "$actual" != "$rev" ]]; then echo "Revision mismatch for $path ($actual instead of $rev)" >&2; exit 1; fi;;
  esac
done < packaging/components
