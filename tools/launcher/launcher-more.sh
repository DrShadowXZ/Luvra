set -eu
cd launcher
get(){
 if [ ! -f "$1" ]; then
 curl --proto '=https' -fsSL --connect-timeout 15 --max-time 240 --retry 3 --retry-all-errors "$2" -o "$1.part"
 tar tf "$1.part" >/dev/null && mv "$1.part" "$1"
 fi
 tar xOf "$1" "$3" > "$1.NOTICE"
}
get musl-1.2.5.tar.gz https://musl.libc.org/releases/musl-1.2.5.tar.gz musl-1.2.5/COPYRIGHT
grep '  musl-1.2.5.tar.gz$' musl.APKBUILD|sha512sum -c -
get zstd-1.5.6.tar.gz https://codeload.github.com/facebook/zstd/tar.gz/refs/tags/v1.5.6 zstd-1.5.6/LICENSE
get zlib-1.3.2.tar.gz https://codeload.github.com/madler/zlib/tar.gz/refs/tags/v1.3.2 zlib-1.3.2/LICENSE
get mimalloc-2.1.7.tar.gz https://codeload.github.com/microsoft/mimalloc/tar.gz/refs/tags/v2.1.7 mimalloc-2.1.7/LICENSE
