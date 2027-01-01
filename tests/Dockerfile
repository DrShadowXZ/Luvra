# Runs the self-test of the AppImage on a plain system. Build with --build-arg BASE=debian:12 and mount the AppImage at /app/Luma.AppImage.
ARG BASE
FROM ${BASE}
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends libgl1 libegl1 libgbm1 libdrm2 fonts-dejavu-core xvfb xauth && rm -rf /var/lib/apt/lists/*
USER 1000:1000
ENV HOME=/tmp/home LUMA_SHOTS=/tmp/screens
CMD mkdir -p "$HOME" "$LUMA_SHOTS" && cat /etc/os-release | head -1 && xvfb-run -a /app/Luma.AppImage --appimage-extract-and-run --self-test && ls -l "$LUMA_SHOTS" && test -s "$LUMA_SHOTS/singularity-about.png"
