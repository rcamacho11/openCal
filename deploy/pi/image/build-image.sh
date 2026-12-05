#!/usr/bin/env bash
# Builds dist/opencal-<id>.img.xz with pi-gen in Docker: Raspberry Pi OS Lite
# (64-bit, bookworm), stages 0 to 2, then stage-opencal, which installs a
# bundle with install.sh --image. make image runs it after make bundle.
# Usage: build-image.sh <bundle.tar.gz>
set -euo pipefail

PI_GEN_TAG=2026-12-02-raspios-bookworm-arm64
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
BUNDLE=${1:?usage: build-image.sh <bundle.tar.gz>}
ID=$(basename "$BUNDLE" .tar.gz); ID=${ID#opencal-}
PIGEN=$ROOT/.build/pi-gen

if [ ! -d "$PIGEN/.git" ]; then
  git clone --quiet --depth 1 --branch "$PI_GEN_TAG" https://github.com/RPi-Distro/pi-gen.git "$PIGEN"
fi
git -C "$PIGEN" fetch --quiet --depth 1 origin tag "$PI_GEN_TAG"
git -C "$PIGEN" checkout --quiet --force "$PI_GEN_TAG"
git -C "$PIGEN" clean --quiet -fdx -e deploy -e work

rm -rf "$PIGEN/stage-opencal"
cp -a "$HERE/stage-opencal" "$PIGEN/stage-opencal"
mkdir -p "$PIGEN/stage-opencal/00-opencal/files"
cp "$BUNDLE" "$PIGEN/stage-opencal/00-opencal/files/"

# The admin password is random and locked by stage-opencal, so nobody knows it.
cat > "$PIGEN/config" <<CONFIG
IMG_NAME=opencal
PI_GEN_RELEASE=openCal
RELEASE=bookworm
DEPLOY_COMPRESSION=xz
TARGET_HOSTNAME=opencal
FIRST_USER_NAME=opencal-admin
FIRST_USER_PASS=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')
DISABLE_FIRST_BOOT_USER_RENAME=1
ENABLE_SSH=0
LOCALE_DEFAULT=en_US.UTF-8
KEYBOARD_KEYMAP=us
KEYBOARD_LAYOUT="English (US)"
TIMEZONE_DEFAULT=Etc/UTC
STAGE_LIST="stage0 stage1 stage2 stage-opencal"
CONFIG

cd "$PIGEN"
# A failed build leaves its container behind, and pi-gen won't start while it exists.
docker rm -v opencal-pigen >/dev/null 2>&1 || true
CONTAINER_NAME=opencal-pigen PRESERVE_CONTAINER=0 ./build-docker.sh

IMG=$(ls -t "$PIGEN"/deploy/*opencal*.img.xz | head -1)
mkdir -p "$ROOT/dist"
cp "$IMG" "$ROOT/dist/opencal-$ID.img.xz"
(cd "$ROOT/dist" && shasum -a 256 "opencal-$ID.img.xz" > "opencal-$ID.img.xz.sha256")
echo "image: dist/opencal-$ID.img.xz"
