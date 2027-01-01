set -eu
image=$1
shift
case ${1:-} in
 --appimage-offset) echo 1048576; exit;;
 --appimage-version) echo 'Luvra offline 1.1.0'; exit;;
 --appimage-extract-and-run) shift;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
dd if="$image" of="$tmp/unsquashfs" bs=65536 skip=4 count=12 2>/dev/null
chmod 700 "$tmp/unsquashfs"
if [[ ${1:-} == --appimage-extract ]];then
  "$tmp/unsquashfs" -processors 2 -no-progress -o 1048576 -d squashfs-root "$image"
else
  "$tmp/unsquashfs" -processors 4 -no-progress -q -o 1048576 -d "$tmp/app" "$image"
  "$tmp/app/AppRun" "$@"
fi
