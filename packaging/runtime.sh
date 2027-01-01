set -eu
image=$1
shift
case ${1:-} in
 --appimage-offset) echo 65536; exit;;
 --appimage-version) echo 'Luvra setup 1.1.0'; exit;;
 --appimage-extract) exec unsquashfs -o 65536 -d squashfs-root "$image";;
 --appimage-extract-and-run) shift;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
unsquashfs -processors 2 -no-progress -q -o 65536 -d "$tmp/app" "$image"
"$tmp/app/AppRun" "$@"
