# Luvra 1.1.0 offline release

Keep the source ZIP, Launcher.tar, Applications.tar, Runtime.tar, Qt.tar, Chromium.tar.gz, Notices.tar.gz and SHA256SUMS beside the AppImage in the same public release. Keep all source assets accessible without extra charge for the duration of binary distribution. GitHub’s automatic repository archive omits dependency sources. The app runs without downloading those archives.

## Distribution and source map

- Luvra original source, artwork and dashboard use MIT. Keep LICENSE. The license applies only to original work. The other programs run separately. No extra restrictions apply to modification, relinking or reverse engineering for debugging modified libraries.
- Launcher.tar includes the MIT wrapper, patched musl and zlib sources and the separate GPL-2.0-or-later unsquashfs program. The script applies the included patches and builds the static executables. See third-party/launcher for notices.
- Applications.tar contains Flatpak manifests, Git working trees under apps/git/<commit> and downloaded crates under apps/downloads/<SHA256>. Match manifest tags and annotated objects through source-check.json using the resolved commit. Place each nested.json pin at its parent and path. Git LFS pointers for upstream sample images, screenshots and test fonts remain pointers. They are outside the shipped programs. Use the supplied manifests for build options, patches, module order and Cargo source replacement.
- OpenRGB, Effects and Visual Map declare GPL-2.0-or-later. Use GPLv3 for these builds. See their respective metainfo and license directories. Use the BSD terms for HIDAPI and Apache-2.0 for Mbed TLS where offered. See git-notices for their full terms. Fan Control uses GPL-3.0-only. The nested libsensors library includes LGPL-2.1-or-later source and its build files. Rebuild Fan Control with the modified nested tree to replace it.
- third-party/rust-selected.json records the Linux Cargo dependency graph, including build dependencies. 513 registry packages and 44 Git or workspace entries have notice paths. Repository terms are identified where package metadata was blank. The graph is broader than a link map. The drm-fourcc attribution uses its README and declared MIT terms.
- Qt.tar contains Qt sources. Insert Chromium.tar.gz under qtwebengine/src/3rdparty with the outer directory stripped, matching commit 06cf2ce6911406bf2326090592d4e17b444f5070 and tree 6640dd2f07e2ecb6a09bd723ce3750debd4ec9ae. See chromium-index.json and chromium-credits. Qt shared libraries, PySide6 and Shiboken use LGPLv3 where available. PySide extension RPATHs were removed. Chromium, Blink and other embedded components retain separate licenses.
- Runtime.tar includes CPython, glibc, PySide, library sources and KDE and freedesktop build recipes. runtime-map.json maps payload hashes to source candidates. runtime-correspondence.json includes a superset of dependencies from the reference build, including removed plugins. Some matches rely on upstream commit metadata. Use the matching recipe patches. Preserve the PSF, LGPL and other notices under third-party. Notices.tar.gz reproduces the notice directory in the AppImage, including the GPL and LGPL texts under org.kde.Platform/licenses/flatpak-kde-runtime/qtwebengine/LICENSES.

## Repackage

Use a fresh checkout on x86-64 Linux. Install GCC, GNU make, patch, binutils, Python 3.11+, tar, coreutils, patchelf, squashfs-tools and Node.js 22+ for building. Prepare the five Flatpak revisions in packaging/components under /var/lib/flatpak or set FLATPAK_ROOT to a matching installation. These steps reproduce packaging from those binaries. Building the dependencies themselves uses their respective upstream toolchains and manifests. Run inside the extracted source directory with release assets in its parent.

```sh
set -eu
(cd .. && sha256sum -c SHA256SUMS)
bash tools/sources/verify-inputs.sh
tar xf ../Launcher.tar
bash launcher/build-launcher.sh
bash packaging/bundle.sh
cmp Luma.AppDir/third-party/inventory.sha256 <(tar xOf ../Notices.tar.gz third-party/inventory.sha256)
tar xf ../Notices.tar.gz -C Luma.AppDir
node ui/build.mjs
bash packaging/build.sh
```

The interface lives in ui/. `node ui/build.mjs` writes one page per scene to Luma.AppDir/pages and needs no packages. `bash ui/engine/build.sh` rebuilds the compiled light engine and the baked scenes and needs Blood 0.0.29 or newer.

For modified builds regenerate inventory and notices and update source packages. Do not overwrite a changed inventory with release metadata.

## Library replacement

In an empty directory run the AppImage with --appimage-extract. Replace compatible objects in squashfs-root/lib, lib/python3.14/site-packages or plugins under that root. Run squashfs-root/AppRun --self-test in a desktop session. For regular use back up ~/.config/luma and run squashfs-root/AppRun --install-runtime followed by squashfs-root/AppRun. The install updates the per-user runtime and services. No signature check prevents replacement.

## Verification scope

Version 1.1.0 changes the interface and the build scripts. Its bundled programs and libraries are the ones from 1.0.0, and all 875 files match the payload inventory. Two separate builds from the source package gave the same AppImage byte for byte. The self-test opened every page of the six scenes in a desktop session. Lighting and cooling were checked with example devices, not with physical ones.

The results below are from 1.0.0 and were not repeated for 1.1.0.

A clean rebuild from the packaged sources and pinned Flatpak binaries matched the AppImage byte for byte. The payload inventory covers 875 files. Checks matched 12,724 Git blob entries counting repeats, 765 application archive records and all available hashes in runtime-correspondence.json. The network-disabled Debian 12 and Ubuntu 24.04 tests rendered seven pages. Debian also ran with changed RPATHs in Qt Core, WebEngine Core and the PySide QtCore binding. The tests use virtual displays without physical devices. They do not validate controller permissions, suspend, native file dialogs or hardware access.

See [GPL section 6](https://choosealicense.com/licenses/gpl-3.0/), [LGPL section 4](https://choosealicense.com/licenses/lgpl-3.0/) and [Qt WebEngine licensing](https://doc.qt.io/qt-6/qtwebengine-licensing.html). This is an engineering review. Source and notice inventories do not independently establish the license of every compiled object.
