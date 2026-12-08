#!/usr/bin/env bash
# Installs or updates openCal on a Raspberry Pi running Raspberry Pi OS Lite
# (64-bit, bookworm). Run it as root from inside an unpacked bundle, which
# make bundle builds and make deploy and make image both use. It never uses
# the network: apt reads only the bundle's debs/ and pip only its wheels/.
#
#   sudo deploy/pi/install.sh            install this release and switch to it
#   deploy/pi/install.sh --image         the same inside the pi-gen chroot:
#                                        no backup, no restart, no status check
#
# Safe to run again. It never creates or touches secret.key: the server makes
# it on first start in /var/lib/opencal. See docs/deployment.md and pages 15
# and 16 of docs/diagrams/opencal.drawio.
set -euo pipefail

PREFIX=${OPENCAL_PREFIX:-/opt/opencal}
DATA_DIR=${OPENCAL_DATA_DIR:-/var/lib/opencal}
KIOSK_HOME=/var/lib/opencal-kiosk
STATUS_WAIT=30

IMAGE=0
case "${1:-}" in
  --image) IMAGE=1 ;;
  "") ;;
  *) echo "usage: install.sh [--image]" >&2; exit 2 ;;
esac

say() { echo "openCal: $*"; }
die() { echo "openCal: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this as root (sudo)."

# The release this script came in: <release>/deploy/pi/install.sh
SRC=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
[ -f "$SRC/RELEASE" ] && [ -f "$SRC/BUNDLE" ] || die "no RELEASE or BUNDLE file in $SRC. Use a bundle from make bundle."
ID=$(tr -d '[:space:]' < "$SRC/RELEASE")
[[ "$ID" =~ ^[A-Za-z0-9._-]+$ ]] || die "the release id in $SRC/RELEASE is not valid."
RELEASES=$PREFIX/releases
DEST=$RELEASES/$ID

# ------------------------------------------------------------------ packages

bundle_value() { sed -n "s/^$1=//p" "$SRC/BUNDLE"; }

# Refuses a bundle built for another Pi before anything changes.
check_bundle() {
  local arch os
  arch=$(dpkg --print-architecture)
  os=$(. /etc/os-release && echo "${VERSION_CODENAME:-}")
  [ "$arch" = "$(bundle_value arch)" ] || \
    die "this bundle is for $(bundle_value arch), but this Pi runs $arch. Use Raspberry Pi OS Lite (64-bit)."
  [ "$os" = "$(bundle_value os)" ] || \
    die "this bundle is for Raspberry Pi OS $(bundle_value os), but this Pi runs ${os:-an unknown release}."
}

# apt with the bundle's debs/ as its only source, and its own lists and
# caches, so the Pi's normal apt setup is left as it was.
apt_bundle() {
  local dir=$WORK/apt
  local opts=(
    -o "Dir::Etc::SourceList=$dir/sources.list" -o Dir::Etc::SourceParts=/dev/null
    -o "Dir::State::Lists=$dir/lists" -o "Dir::Cache::Archives=$dir/archives"
    -o Dir::Cache::pkgcache= -o Dir::Cache::srcpkgcache=
    -o Acquire::Languages=none -o APT::Sandbox::User=root
  )
  mkdir -p "$dir/lists/partial" "$dir/archives/partial"
  echo "deb [trusted=yes] file:$SRC/debs ./" > "$dir/sources.list"
  apt-get "${opts[@]}" "$@"
}

install_packages() {
  local missing=() p
  for p in $(bundle_value packages); do
    dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "ok installed" || missing+=("$p")
  done
  if [ ${#missing[@]} -gt 0 ]; then
    say "installing ${missing[*]} from the bundle"
    apt_bundle update -q >/dev/null
    DEBIAN_FRONTEND=noninteractive apt_bundle install -y -q --no-install-recommends "${missing[@]}"
  fi
  python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])' | grep -qx "$(bundle_value python)" || \
    die "the bundle's wheels are for Python $(bundle_value python), but python3 here is another version."
}

# --------------------------------------------------------------------- users

create_users() {
  getent group opencal >/dev/null || groupadd --system opencal
  # The server. It owns the data dir and the key, and is the only member of
  # the opencal group, which the polkit rules check.
  id opencal >/dev/null 2>&1 || useradd --system --gid opencal \
    --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin opencal
  # The kiosk. Cage and Chromium need the screen and the touch input, and a
  # home for Chromium's profile. It can't read the data dir.
  id opencal-kiosk >/dev/null 2>&1 || useradd --system --user-group \
    --home-dir "$KIOSK_HOME" --create-home --shell /usr/sbin/nologin opencal-kiosk
  local g
  for g in video render input; do
    getent group "$g" >/dev/null && usermod -a -G "$g" opencal-kiosk
  done
  chmod 0700 "$KIOSK_HOME"
}

# ------------------------------------------------------------------- release

install_release() {
  if [ -f "$DEST/.complete" ]; then
    say "release $ID is already installed"
    return
  fi
  say "installing release $ID"
  install -d -m 0755 "$RELEASES"
  # A venv's scripts name its own folder, so it is built where it will live,
  # never moved. .complete is written last: a release without it is a
  # half-finished install, and is built again from the start.
  rm -rf "$DEST"
  install -d -m 0755 "$DEST"
  cp -a "$SRC/deploy" "$SRC/RELEASE" "$SRC/BUNDLE" "$DEST/"
  python3 -m venv "$DEST/venv"
  "$DEST/venv/bin/pip" install --quiet --no-cache-dir --no-index --find-links "$SRC/wheels" opencal
  # The service runs venv/bin/opencal, so its Python must exist and load openCal.
  local interp
  interp=$(head -1 "$DEST/venv/bin/opencal" | sed 's/^#!//')
  [ -x "$interp" ] && "$interp" -c 'import opencal.main' \
    || die "release $ID is installed but openCal won't start ($interp)."
  chown -R root:root "$DEST"
  touch "$DEST/.complete"
}

# ------------------------------------------------------------- system files

# Copies a file only when it changed. Prints the path when it did.
place() {
  local mode=$1 from=$2 to=$3
  if ! cmp -s "$from" "$to"; then
    install -D -m "$mode" "$from" "$to"
    echo "$to"
  fi
}

install_system_files() {
  local pi=$DEST/deploy/pi changed
  changed=$(
    place 0644 "$pi/opencal.service" /etc/systemd/system/opencal.service
    place 0644 "$pi/opencal-kiosk.service" /etc/systemd/system/opencal-kiosk.service
    place 0644 "$pi/opencal-setup.service" /etc/systemd/system/opencal-setup.service
    place 0644 "$pi/50-opencal-network.rules" /etc/polkit-1/rules.d/50-opencal-network.rules
    place 0644 "$pi/51-opencal-timezone.rules" /etc/polkit-1/rules.d/51-opencal-timezone.rules
    place 0644 "$pi/99-opencal-usb.rules" /etc/udev/rules.d/99-opencal-usb.rules
  )
  install -d -m 0755 /media/opencal
  if [ "$IMAGE" -eq 0 ] && grep -q 99-opencal-usb <<<"$changed"; then
    udevadm control --reload
  fi
  if [ -n "$changed" ]; then
    say "updated: $(tr '\n' ' ' <<<"$changed")"
  fi
  no_console_blanking
}

# The console would blank after 10 minutes. Cage runs no idle manager, so this
# is the only thing that turns the screen off.
no_console_blanking() {
  local f
  for f in /boot/firmware/cmdline.txt /boot/cmdline.txt; do
    [ -f "$f" ] || continue
    grep -q 'consoleblank=0' "$f" || sed -i '1 s/$/ consoleblank=0/' "$f"
    return
  done
  say "no cmdline.txt found; the console may blank"
}

# ------------------------------------------------------------------ data dir

make_data_dir() {
  # The server's StateDirectory= also does this; it is done here too so the
  # backup below can write into it. The key is left to the server.
  install -d -o opencal -g opencal -m 0700 "$DATA_DIR" "$DATA_DIR/backups"
}

# Copies the database with SQLite's backup API, as the server's user, so a
# sync running at the same moment can't leave a torn copy.
backup_db() {
  local from_id=$1 db=$DATA_DIR/opencal.db out=$DATA_DIR/backups/opencal-$1.db
  [ -f "$db" ] || return 0
  say "backing up the database from release $from_id"
  runuser -u opencal -- "$PREFIX/current/venv/bin/python" - "$db" "$out" <<'PY'
import os, sqlite3, sys
src, out = sys.argv[1], sys.argv[2]
os.umask(0o077)
tmp = out + ".partial"
with sqlite3.connect(src) as a, sqlite3.connect(tmp) as b:
    a.backup(b)
os.replace(tmp, out)
PY
  # Only the backup for the release that is now previous is kept.
  find "$DATA_DIR/backups" -name 'opencal-*.db' ! -name "opencal-$from_id.db" -delete
}

# --------------------------------------------------------------------- links

link_id() { [ -L "$PREFIX/$1" ] && basename "$(readlink "$PREFIX/$1")" || true; }

# Points PREFIX/<name> at a release, replacing the link in one rename.
set_link() {
  local name=$1 id=$2
  if [ -z "$id" ]; then
    rm -f "$PREFIX/$name"
    return
  fi
  ln -sfn "releases/$id" "$PREFIX/$name.new"
  mv -T "$PREFIX/$name.new" "$PREFIX/$name"
}

prune_releases() {
  local keep_a keep_b r
  keep_a=$(link_id current)
  keep_b=$(link_id previous)
  for r in "$RELEASES"/*; do
    [ -e "$r" ] || continue
    case "$(basename "$r")" in
      "$keep_a" | "$keep_b") ;;
      *) rm -rf "$r" ;;
    esac
  done
}

# ------------------------------------------------------------------ services

wait_for_status() {
  python3 "$PREFIX/current/deploy/pi/wait-for-server.py" "$STATUS_WAIT"
}

# ---------------------------------------------------------------------- main

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

check_bundle
install_packages
create_users
install_release
install_system_files

OLD=$(link_id current)

if [ "$IMAGE" -eq 1 ]; then
  # In the chroot nothing runs: no data dir, no backup, no restart. The
  # services start on the first real boot.
  set_link current "$ID"
  set_link previous ""
  systemctl enable opencal.service opencal-kiosk.service opencal-setup.service
  say "image ready with release $ID"
  exit 0
fi

make_data_dir
if [ -n "$OLD" ] && [ "$OLD" != "$ID" ]; then
  backup_db "$OLD"
  set_link previous "$OLD"
fi
set_link current "$ID"

systemctl daemon-reload
systemctl enable --quiet opencal.service opencal-kiosk.service opencal-setup.service
systemctl restart opencal.service

if wait_for_status; then
  systemctl restart opencal-kiosk.service
  prune_releases
  say "deployed $ID. Previous: ${OLD:-none}."
  exit 0
fi

# The new release didn't answer: go back to the one that did.
if [ -n "$OLD" ] && [ "$OLD" != "$ID" ]; then
  systemctl stop opencal.service
  set_link current "$OLD"
  set_link previous ""
  if [ -f "$DATA_DIR/backups/opencal-$OLD.db" ]; then
    install -o opencal -g opencal -m 0600 "$DATA_DIR/backups/opencal-$OLD.db" "$DATA_DIR/opencal.db"
    rm -f "$DATA_DIR/opencal.db-wal" "$DATA_DIR/opencal.db-shm"
  fi
  systemctl restart opencal.service opencal-kiosk.service
  die "$ID did not start in ${STATUS_WAIT} s, rolled back to $OLD. See journalctl -u opencal."
fi
die "$ID did not start in ${STATUS_WAIT} s. See journalctl -u opencal."
