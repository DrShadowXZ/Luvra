#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/../Luma.AppDir
root=${FLATPAK_ROOT:-/var/lib/flatpak}
K=$root/runtime/org.kde.Platform/x86_64/6.12/active/files
L=$K/lib/x86_64-linux-gnu
O=$root/app/org.openrgb.OpenRGB/current/active/files
F=$root/app/io.github.wiiznokes.fan-control/current/active/files
mkdir -p bin lib plugins defaults/OpenRGB/plugins licenses translations
cp "$O"/bin/openrgb "$F"/bin/fan-control "$K"/bin/python3.14 "$K"/lib/libexec/QtWebEngineProcess bin/
cp -L "$O"/lib/libhidapi-hotplug-hidraw.so.0 lib/
cp -L "$O"/lib/libmbed*.so.* lib/
cp "$root"/runtime/org.openrgb.OpenRGB.Plugin.{Effects,VisualMap}/x86_64/5/active/files/*.so defaults/OpenRGB/plugins/
cp -r "$K"/resources .
mkdir -p translations/qtwebengine_locales
cp "$K"/translations/qtwebengine_locales/en-US.pak translations/qtwebengine_locales/
cp -r "$K"/lib/plugins/{iconengines,platforms,wayland-*client,wayland-shell-integration,xcbglintegrations,tls,platforminputcontexts,egldeviceintegrations} plugins/
mkdir -p plugins/{platformthemes,imageformats}
cp "$K"/lib/plugins/platformthemes/libqxdgdesktopportal.so plugins/platformthemes/
cp "$K"/lib/plugins/imageformats/libq{gif,ico,jpeg,svg,webp}.so plugins/imageformats/
P=$K/lib/python3.14
tar -C "$K/lib" --exclude=site-packages --exclude=__pycache__ --exclude=test --exclude=idlelib --exclude=tkinter -cf - python3.14 | tar -C lib -xf -
D=lib/python3.14/site-packages
mkdir -p "$D"/{PySide6,shiboken6}
cp "$P"/site-packages/shiboken6/{*.py,*.so} "$D/shiboken6/"
cp -r "$P"/site-packages/PySide6/{*.py,support,Qt{Core,DBus,Gui,Widgets,Network,PrintSupport,WebChannel,WebEngineCore,WebEngineWidgets,OpenGL,OpenGLWidgets,Qml,Quick,Svg}.abi3.so} "$D/PySide6/"
cp -L "$P"/site-packages/{shiboken6,PySide6}/lib*.so.6.12 lib/
cp -L "$L"/{ld-linux-x86-64.so.2,libc.so.6,libm.so.6,libdl.so.2,libpthread.so.0,librt.so.1,libresolv.so.2,libutil.so.1} lib/
python3 - "$L" <<'PY'
from pathlib import Path
import re,subprocess,shutil,sys
root=Path(sys.argv[1])
queue=[x for d in ('lib','plugins','defaults','bin') for x in Path(d).rglob('*') if x.is_file() and ('.so' in x.name or x.parent.name=='bin')]
while queue:
    src=queue.pop()
    for name in re.findall(r'NEEDED.*?\[(.*?)\]',subprocess.run(['readelf','-d',src],stderr=subprocess.DEVNULL,stdout=subprocess.PIPE,text=True).stdout):
        target=Path('lib')/name
        if target.exists() or name.startswith(('libGL','libEGL','libdrm','libvulkan','libgbm')):continue
        if not (root/name).exists():print('Host dependency',name);continue
        shutil.copy(root/name,target)
        queue.append(target)
PY
du -sh .
mkdir -p loaders
for binary in openrgb fan-control python3.14;do cp lib/ld-linux-x86-64.so.2 "loaders/$binary";done
ln -sfn luma.svg .DirIcon
patchelf --remove-rpath lib/python3.14/site-packages/PySide6/*.so
bash ../packaging/notices.sh
