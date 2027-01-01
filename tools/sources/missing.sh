set -eu
pin() {
 name=$1; rev=$2; shift 2
 d=libraries/$name-$rev.git
 git init -q --bare "$d"
 for repo in "$@"; do
  if timeout 100 git -C "$d" -c credential.interactive=false fetch --depth=1 --no-tags "$repo" "$rev" && git -C "$d" cat-file -e "$rev^{commit}"; then
   git -C "$d" update-ref refs/heads/source "$rev"
   git -C "$d" archive --prefix="$name-$rev/" "$rev" |gzip -n > "libraries/$name-$rev.tar.gz"
   echo "Verified $name $repo $rev"
   return
  fi
 done
 echo "Incomplete $name"
}
export GIT_TERMINAL_PROMPT=0
pin snappy 9c28114a38866f6deeaa826db918293bc28ae410 https://github.com/google/snappy.git
pin bzip2 6a8690fc8d26c815e798c588f796eabe9d684cf0 https://sourceware.org/git/bzip2.git https://github.com/libarchive/bzip2.git https://gitlab.com/bzip2/bzip2.git
pin readline f95e81428a77b37d83e56c0c7099956e8a7adfc8 https://git.savannah.gnu.org/git/readline.git https://github.com/gnu-mirror-unofficial/readline.git https://github.com/gnu-readline/readline.git https://codeberg.org/gnu-readline/readline.git
