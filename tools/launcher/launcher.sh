set -eu
mkdir -p launcher
cd launcher
curl --retry 2 -fsSL --max-time 120 https://github.com/libfuse/libfuse/releases/download/fuse-3.15.0/fuse-3.15.0.tar.xz -o fuse.tar.xz
echo '70589cfd5e1cff7ccd6ac91c86c01be340b227285c5e200baa284e401eea2ca0  fuse.tar.xz'|sha256sum -c -
curl --retry 2 -fsSL --max-time 120 https://github.com/vasi/squashfuse/archive/0.5.2.tar.gz -o squashfuse.tar.gz
echo 'db0238c5981dabbd80ee09ae15387f390091668ca060a7bc38047912491443d3  squashfuse.tar.gz'|sha256sum -c -
for a in *.tar.*;do tar tf "$a"|grep -E '/(COPYING|LICENSE)[^/]*$'|while read -r f;do tar xOf "$a" "$f" > "$a-${f##*/}.txt"; done;done
for f in GPL2 LGPL2;do tar xOf fuse.tar.xz "fuse-3.15.0/$f.txt" > "$f.txt";done
