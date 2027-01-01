import json,hashlib,re,subprocess,concurrent.futures as cf
from pathlib import Path
mods=set('''minizip snappy kimageformats bzip2 ncurses pcre2 readline xz zlib-ng zstd karchive alsa-lib aom brotli dav1d dbus-base expat fontconfig freetype gcc-base gdbm glib graphite2 harfbuzz highway icu jpeg lcms libavif libeconf libffi libglvnd libheif libjxl libpng libtiff libusb libwebp libxkbcommon libxml2 libxslt nspr nss openal openjpeg openssl opus pipewire-base sqlite svt-av1 systemd-base util-linux-base wayland xcb-util xcb-util-cursor xcb-util-image xcb-util-keysyms xcb-util-renderutil xcb-util-wm xorg-lib-ice xorg-lib-sm xorg-lib-x11 xorg-lib-xau xorg-lib-xcb xorg-lib-xcomposite xorg-lib-xdamage xorg-lib-xext xorg-lib-xfixes xorg-lib-xkbfile xorg-lib-xrandr xorg-lib-xrender'''.split())
dest=Path('libraries');dest.mkdir(exist_ok=True)
def get(a):
 s=a['source']; names=sorted({Path(m).stem for m in a['modules']}&mods)
 if not names or s['type'] not in ('git','archive'):return
 url=s['url']; rev=s.get('commit','')[-40:]
 if rev:
  u=url.removesuffix('.git')
  if 'github.com/' in u:url=u.replace('github.com','codeload.github.com')+'/tar.gz/'+rev
  elif 'gitlab.' in u or 'invent.kde.org' in u:url=f"{u}/-/archive/{rev}/{u.split('/')[-1]}-{rev}.tar.gz"
  elif 'gcc.gnu.org' in u:url='https://codeload.github.com/gcc-mirror/gcc/tar.gz/'+rev
  elif 'git.kernel.org' in u:url='https://codeload.github.com/util-linux/util-linux/tar.gz/'+rev
  elif 'git.savannah.gnu.org' in u:url='https://codeload.github.com/gnu-mirror-unofficial/readline/tar.gz/'+rev
  elif 'sourceware.org' in u:url='https://sourceware.org/git/?p=bzip2.git;a=snapshot;h='+rev+';sf=tgz'
  elif 'googlesource.com' in u:url=u+'/+archive/'+rev+'.tar.gz'
  elif 'code.videolan.org' in u:url='https://codeload.github.com/videolan/dav1d/tar.gz/'+rev
  elif u.startswith('kde:'):url='https://invent.kde.org/'+u[4:]+'/-/archive/'+rev+'/'+rev+'.tar.gz'
  else:print('manual',url,rev,flush=True);return
 name=names[0]+'-'+url.split('/')[-1]+('.tar.gz' if 'codeload' in url else '')
 p=dest/name;t=dest/(name+'.part')
 if p.exists():return
 if subprocess.call(['curl','-fsSL','--proto','=https','--max-time','1800','--connect-timeout','20','--retry','2','--retry-all-errors','-o',t,url]):print('failed',url,flush=True);return
 with t.open('rb') as f:h=hashlib.file_digest(f,'sha256').hexdigest()
 if s.get('sha256',h)!=h or subprocess.call(['tar','tf',t],stdout=subprocess.DEVNULL):print('invalid',url,flush=True);return
 t.rename(p);print('OK',name,h,flush=True)
with cf.ThreadPoolExecutor(3) as pool:list(pool.map(get,sorted(json.load(open('runtime-inputs.json')),key=lambda a:'components/_private/gcc-base.bst' in a['modules'])))
