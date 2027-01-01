#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node ui/build.mjs
a=$tmp/app
d=$a/Luma.AppDir
mkdir -p "$d/bin"
cp LICENSE REVIEW.md README.md components runtime.c runtime.sh build-public.sh bootstrap bundle.sh notices.sh "$a/"
install -m755 bootstrap "$a/AppRun"
cp Luma.AppDir/{luma.svg,luma.desktop} "$a/"
ln -s luma.svg "$a/.DirIcon"
cp Luma.AppDir/bin/qt.conf "$d/bin/"
cp Luma.AppDir/{AppRun,VERSION,LICENSE,backup.py,recall.py,engine.py,frame.py,main.py,motion.py,onboard.py,sleep.py,thermal.py,cooling,lighting,luma-backup.path,luma-backup.service,luma-cooling.service,luma-lighting.desktop.in,luma-motion.service,luma-sleep.service,luma.desktop,luma.svg,notices.txt,webengine} "$d/"
cp -r Luma.AppDir/pages "$d/"
chmod +x "$d"/{AppRun,webengine,lighting,cooling}
python3 -c 'import json;print(json.dumps(open("runtime.sh").read()))' > "$tmp/launch.h"
cc -Os -Wall -Wextra -Wl,--build-id=none -I"$tmp" -o "$tmp/runtime" runtime.c
test "$(stat -c %s "$tmp/runtime")" -le 65536
truncate -s 65536 "$tmp/runtime"
printf 'AI\002' | dd of="$tmp/runtime" bs=1 seek=8 conv=notrunc status=none
mksquashfs "$a" "$tmp/data" -noappend -all-root -processors 3 -no-progress -mkfs-time 0 -all-time 0
out=${OUTPUT:-Luvra-$(<Luma.AppDir/VERSION)-setup.AppImage}
cat "$tmp/runtime" "$tmp/data" > "$out"
chmod +x "$out"
