#!/bin/bash
# Cuts the fonts down to the characters the page can show. Needs fonttools with brotli (pyftsubset).
# Only the copyright and license entries of the name table stay: a cut font may not carry a reserved name.
set -e
cd "$(dirname "$0")"
from=${FONTS:-/usr/share/fonts/truetype}
cut_font() { # name file
  pyftsubset "$from/$2" --output-file="$1.woff2" --flavor=woff2 --name-IDs='0,13,14' --layout-features='kern,liga,tnum,calt,ccmp,locl,mark' \
    --unicodes='U+20-7E,U+A0-17F,U+2010-2015,U+2018-201E,U+2022,U+2026,U+20AC,U+2190-2195,U+2212'
}
cut_font inter-400 inter-zorin-os/Inter-Regular.ttf
cut_font inter-600 inter-zorin-os/Inter-SemiBold.ttf
cut_font condensed-400 roboto/unhinted/RobotoCondensed-Regular.ttf
cut_font condensed-700 roboto/unhinted/RobotoCondensed-Bold.ttf
cut_font mono-400 jetbrains-mono-zorin-os/JetBrainsMono-Regular.ttf
cut_font michroma michroma-zorin-os/Michroma-Regular.ttf
cut_font roboto-300 roboto/unhinted/RobotoTTF/Roboto-Light.ttf
cut_font roboto-500 roboto/unhinted/RobotoTTF/Roboto-Medium.ttf
cut_font outfit-400 outfit-gothic-zorin-os/OutfitGothic-Regular.ttf
cut_font outfit-700 outfit-gothic-zorin-os/OutfitGothic-Bold.ttf
cut_font swarm-300 selawik-zorin-os/selawkl.ttf
cut_font swarm-400 selawik-zorin-os/selawk.ttf
cut_font swarm-600 selawik-zorin-os/selawksb.ttf
cut_font gelasio-400 gelasio-zorin-os/Gelasio-Regular.ttf
cut_font gelasio-600 gelasio-zorin-os/Gelasio-SemiBold.ttf
cut_font gelasio-italic gelasio-zorin-os/Gelasio-Italic.ttf
