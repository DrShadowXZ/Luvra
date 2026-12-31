"""Map each bundled file to a candidate build element. Never infer redistribution permission."""
from pathlib import Path
import json,sys,re
root=Path(sys.argv[1])
manifest=json.loads((root/'third-party/org.kde.Platform/manifest.json').read_text())
modules={Path(m['name']).stem:m['name'] for m in manifest['modules']}
patterns={
'glibc':'ld-linux.*|c|dl|m|pthread|resolv|rt|util','gcc-base':'atomic|gcc_s|stdc[+][+]','karchive':'KF6Archive','libglvnd':'OpenGL','svt-av1':'SvtAv1Enc','alsa-lib':'asound','util-linux-base':'blkid|mount','brotli':'brotli.*','bzip2':'bz2','openssl':'crypto|ssl','dbus-base':'dbus-1','libeconf':'econf','libffi':'ffi','glib':'gio-2.0|glib-2.0|gmodule-2.0|gobject-2.0','harfbuzz':'harfbuzz.*','libheif':'heif','highway':'hwy','icu':'icu.*','libjxl':'jxl.*','lcms':'lcms2','xz':'lzma','zlib-ng':'z','ncurses':'ncursesw|panelw|tinfow','nspr':'nspr4|plc4|plds4','nss':'nss3|nssutil3','openjpeg':'openjp2','pcre2':'pcre2.*','pipewire-base':'pipewire.*','libpng':'png16','libwebp':'sharpyuv|webp.*','sqlite':'sqlite3','systemd-base':'systemd|udev','libtiff':'tiff','libusb':'usb-1.0','wayland':'wayland.*','libxkbcommon':'xkbcommon.*','libxml2':'xml2','libxslt':'xslt','libavif':'avif','xorg-lib-x11':'X11-xcb','xcb-util-wm':'xcb-icccm','xcb-util-renderutil':'xcb-render-util','xcb-util-cursor':'xcb-cursor','xcb-util-keysyms':'xcb-keysyms','xcb-util-image':'xcb-image','xcb-util':'xcb-util','xorg-lib-xcb':'xcb.*','qtwebengine':'Qt6(WebEngine.*|Pdf)','qtdeclarative':'Qt6(Qml.*|Quick.*)','qt5compat':'Qt6Core5Compat','qtpositioning':'Qt6Positioning','qtwebchannel':'Qt6WebChannel','qtsvg':'Qt6Svg','qtwayland':'Qt6(Wayland.*|WlShell.*)','qtbase':'Qt6.*'}
def source(f):
 p=Path(f);n=p.name.removeprefix('lib').split('.so')[0]
 if 'PySide6' in f or 'shiboken' in f or n.startswith('pyside'):return 'pyside-setup'
 if 'python3.14' in f:return 'python3'
 if f.startswith(('resources/','translations/')) or n=='QtWebEngineProcess':return 'qtwebengine'
 if f.startswith('plugins/'):
  if n.startswith('kimg_'):return 'kimageformats'
  if n=='qpdf':return 'qtwebengine'
  if 'svg' in n:return 'qtsvg'
  if 'wayland' in f:return 'qtwayland'
  if 'imageformats' in f and n not in ('qgif','qico','qjpeg'):return 'qtimageformats'
  return 'qtbase'
 if n.startswith(('mbed','hidapi','openrgb','OpenRGB')):return 'org.openrgb.OpenRGB'
 if n=='fan-control':return 'io.github.wiiznokes.fan-control'
 if f.startswith('loaders/'):return 'glibc'
 if f=='bin/qt.conf':return 'Luvra'
 for k,v in patterns.items():
  if re.fullmatch(v,n):return k
 if n.startswith('X') or n in ['ICE','SM','xkbfile']:return 'xorg-lib-'+n.lower()
 return n
rows=[]
for line in (root/'third-party/inventory.sha256').read_text().splitlines():
 digest,f=line.split(None,1)
 key='glibc' if f.startswith('loaders/') else source(f)
 if f.startswith('defaults/'):key='org.openrgb.OpenRGB.Plugin.'+('VisualMap' if 'Visual' in f else 'Effects')
 rows.append(dict(file=f,sha256=digest,candidate=key,element=modules.get(key)))
print(len(rows),'files. Check external or unmatched elements:',sorted({r['candidate'] for r in rows if not r['element']}))
Path('runtime-map.json').write_text(json.dumps(rows,indent=2))
