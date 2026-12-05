#!/usr/bin/env bash
# Builds opencal-<id>.tar.gz: everything a Raspberry Pi needs to install
# openCal with no network. Runs inside an arm64 Debian bookworm container,
# which is Raspberry Pi OS bookworm without the Raspberry Pi repository, so
# the repository is added. make bundle starts it:
#
#   docker run --platform linux/arm64 -v <repo>:/src:ro -v <repo>/dist:/out \
#     -e RELEASE_ID=<id> debian:bookworm bash /src/deploy/pi/bundle.sh
#
# The frontend must already be built into backend/opencal/static.
# See docs/deployment.md, The bundle.
set -euo pipefail

: "${RELEASE_ID:?set RELEASE_ID}"
SRC=${SRC:-/src}
OUT=${OUT:-/out}
NAME=opencal-$RELEASE_ID
WORK=/tmp/$NAME
OS=bookworm
# What the wall runs, and what cage and Chromium need to draw without the
# recommended packages: Mesa's drivers and one fallback font.
PACKAGES="python3-venv cage chromium libgl1-mesa-dri libegl-mesa0 fonts-dejavu-core"

say() { echo "bundle: $*"; }

[ "$(dpkg --print-architecture)" = arm64 ] || { echo "bundle: run this in an arm64 container" >&2; exit 1; }
[ -f "$SRC/backend/opencal/static/index.html" ] || { echo "bundle: run make build first" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
say "preparing the build container"
apt-get update -q
apt-get install -y -q --no-install-recommends ca-certificates curl gpg dpkg-dev python3 python3-venv >/dev/null
curl -fsSL https://archive.raspberrypi.com/debian/raspberrypi.gpg.key | gpg --dearmor -o /usr/share/keyrings/raspberrypi.gpg
echo "deb [signed-by=/usr/share/keyrings/raspberrypi.gpg] http://archive.raspberrypi.com/debian $OS main" \
  > /etc/apt/sources.list.d/raspi.list
apt-get update -q

rm -rf "$WORK"
mkdir -p "$WORK/debs" "$WORK/wheels" "$OUT"

# ------------------------------------------------------------------- debs

# Every package the list needs, all the way down, whether or not this
# container has it, so the Pi can upgrade an older library from the bundle
# instead of going online for it.
say "collecting packages"
# shellcheck disable=SC2086
apt-cache depends --recurse --no-recommends --no-suggests --no-conflicts \
  --no-breaks --no-replaces --no-enhances $PACKAGES \
  | grep -E '^[a-z0-9]' | sort -u > /tmp/wanted
# Virtual packages have no file to download.
: > /tmp/real
while read -r p; do
  if apt-cache show --no-all-versions "$p" >/dev/null 2>&1; then echo "$p" >> /tmp/real; fi
done < /tmp/wanted
(cd "$WORK/debs" && xargs -a /tmp/real apt-get download -q >/dev/null)
(cd "$WORK/debs" && dpkg-scanpackages --multiversion . /dev/null > Packages 2>/dev/null)
say "$(find "$WORK/debs" -name '*.deb' | wc -l) packages"

# ----------------------------------------------------------------- wheels

say "building wheels"
mkdir -p /tmp/backend
tar -C "$SRC/backend" --exclude=tests --exclude='*.egg-info' --exclude=__pycache__ \
  --exclude=.pytest_cache -cf - . | tar -C /tmp/backend -xf -
python3 -m venv /tmp/venv
/tmp/venv/bin/pip install --quiet --upgrade pip wheel
/tmp/venv/bin/pip wheel --quiet --wheel-dir "$WORK/wheels" /tmp/backend
say "$(find "$WORK/wheels" -name '*.whl' | wc -l) wheels"

# ---------------------------------------------------------------- release

mkdir -p "$WORK/deploy"
cp -a "$SRC/deploy/pi" "$WORK/deploy/pi"
echo "$RELEASE_ID" > "$WORK/RELEASE"
cat > "$WORK/BUNDLE" <<EOF
os=$OS
arch=arm64
python=$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')
packages=$PACKAGES
EOF

tar -C /tmp --owner=0 --group=0 -czf "$OUT/$NAME.tar.gz.partial" "$NAME"
mv "$OUT/$NAME.tar.gz.partial" "$OUT/$NAME.tar.gz"
(cd "$OUT" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256")
say "$OUT/$NAME.tar.gz ($(du -h "$OUT/$NAME.tar.gz" | cut -f1))"
