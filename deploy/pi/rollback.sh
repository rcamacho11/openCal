#!/usr/bin/env bash
# Switches openCal back to the release before the last deploy, and the
# database back to just before that deploy. The newer database is kept as
# opencal.db.rolled-back. Run on the Pi:
#
#   sudo /opt/opencal/current/deploy/pi/rollback.sh
#
# See docs/deployment.md, Updating and rolling back.
set -euo pipefail

PREFIX=${OPENCAL_PREFIX:-/opt/opencal}
DATA_DIR=${OPENCAL_DATA_DIR:-/var/lib/opencal}

say() { echo "openCal: $*"; }
die() { echo "openCal: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this as root (sudo)."

link_id() { [ -L "$PREFIX/$1" ] && basename "$(readlink "$PREFIX/$1")" || true; }
set_link() {
  ln -sfn "releases/$2" "$PREFIX/$1.new"
  mv -T "$PREFIX/$1.new" "$PREFIX/$1"
}

NOW=$(link_id current)
BACK=$(link_id previous)
[ -n "$BACK" ] && [ -d "$PREFIX/releases/$BACK" ] || die "there is no previous release to go back to."
BACKUP=$DATA_DIR/backups/opencal-$BACK.db

say "rolling back from $NOW to $BACK"
systemctl stop opencal-kiosk.service opencal.service

set_link current "$BACK"
set_link previous "$NOW"

if [ -f "$BACKUP" ]; then
  if [ -f "$DATA_DIR/opencal.db" ]; then
    mv "$DATA_DIR/opencal.db" "$DATA_DIR/opencal.db.rolled-back"
  fi
  rm -f "$DATA_DIR/opencal.db-wal" "$DATA_DIR/opencal.db-shm"
  install -o opencal -g opencal -m 0600 "$BACKUP" "$DATA_DIR/opencal.db"
else
  say "no database backup for $BACK, so the database is left as it is"
fi

systemctl start opencal.service
if python3 "$PREFIX/current/deploy/pi/wait-for-server.py" 30; then
  systemctl start opencal-kiosk.service
  say "rolled back to $BACK"
else
  systemctl start opencal-kiosk.service
  die "$BACK did not answer in 30 s either. See journalctl -u opencal."
fi
