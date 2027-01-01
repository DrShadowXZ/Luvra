#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c launcher.sha256
base=$PWD
mkdir -p build
cd build
for f in ../musl-1.2.5.tar.gz ../zlib-1.3.2.tar.gz ../squashfs-tools.tar.gz;do tar xf "$f";done
prefix=$PWD/toolchain
(cd musl-1.2.5
while read -r f;do patch -p1 < "$base/musl-patches/$f";done < "$base/musl-patches/list"
./configure --disable-shared --prefix="$prefix"
make -j6
make install)
export CC=$prefix/bin/musl-gcc
(cd zlib-1.3.2; patch -p1 < "$base/zlib.patch"; ./configure --static --prefix="$prefix"; make -j6 libz.a; cp libz.a "$prefix/lib"; cp zconf.h zlib.h "$prefix/include")
make -C squashfs-tools-4.6.1/squashfs-tools -j6 CC="$CC" LDFLAGS=-static XATTR_SUPPORT=0 unsquashfs
cp squashfs-tools-4.6.1/squashfs-tools/unsquashfs .
strip unsquashfs
python3 -c 'import json;print(json.dumps(open("../offline.sh").read()))' > launch.h
"$CC" -static -Os -s -I. ../runtime.c -o runtime
test "$(stat -c %s runtime)" -le 262144
test "$(stat -c %s unsquashfs)" -le 786432
truncate -s 262144 runtime
printf 'AI\002' | dd of=runtime bs=1 seek=8 conv=notrunc status=none
cat unsquashfs >> runtime
truncate -s 1048576 runtime
