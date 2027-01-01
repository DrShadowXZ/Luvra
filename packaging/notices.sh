#!/bin/bash
set -eu
root=${FLATPAK_ROOT:-/var/lib/flatpak}
for src in "$root"/{runtime/org.kde.Platform/x86_64/6.12,app/org.openrgb.OpenRGB/current,app/io.github.wiiznokes.fan-control/current,runtime/org.openrgb.OpenRGB.Plugin.{Effects,VisualMap}/x86_64/5}/active/files; do
  id=${src#"$root/"}; id=${id#*/}; id=${id%%/*}
  d=third-party/$id
  mkdir -p "$d"
  cp "$src"/manifest*.json "$d/"
  cp -a "$src/share/licenses" "$d/"
  if [[ $id != org.kde.Platform ]];then cp "$src"/share/metainfo/*.xml "$d/";fi
done
python3 - <<'PY'
from pathlib import Path
import os,hashlib
for p in Path('third-party').rglob('*'):
    if p.is_symlink():
        target=os.readlink(p)
        if target.startswith('/usr/share/licenses/'):
            local=Path('third-party/org.kde.Platform/licenses')/target[20:]
            if not local.is_file():raise ValueError(local)
            p.unlink()
            p.symlink_to(os.path.relpath(local,p.parent))
with open('third-party/inventory.sha256','w') as f:
    for d in ('bin','plugins','lib','loaders','resources','translations','defaults'):
        for p in sorted(Path(d).rglob('*')):
            if p.is_file():print(hashlib.sha256(p.read_bytes()).hexdigest(),p,file=f)
PY
