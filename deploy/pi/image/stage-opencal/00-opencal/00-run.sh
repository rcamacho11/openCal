#!/bin/bash -e
# Puts openCal on Raspberry Pi OS Lite with the same install.sh as make
# deploy, from the bundle build-image.sh copied into files/. Nothing here
# uses the network. See docs/deployment.md, Image for families.

BUNDLE=$(ls files/opencal-*.tar.gz)
NAME=$(basename "$BUNDLE" .tar.gz)
# Not /tmp: on_chroot mounts an empty tmpfs there.
STAGING=/root/opencal-bundle
mkdir -p "${ROOTFS_DIR}${STAGING}"
tar -xzf "$BUNDLE" -C "${ROOTFS_DIR}${STAGING}"

on_chroot <<CHROOT
set -e
${STAGING}/${NAME}/deploy/pi/install.sh --image
# The admin user is only for SSH, which is off. Imager can add its own.
passwd -l "${FIRST_USER_NAME}"
CHROOT
rm -r "${ROOTFS_DIR}${STAGING}"

# Raspberry Pi OS keeps Wi-Fi switched off until a country is set: pi-gen
# writes WirelessEnabled=false into NetworkManager's state, and every scan is
# empty (issue #84). The wall sets up Wi-Fi in the app, so the radio starts on
# with the world regulatory domain, which is allowed everywhere. NetworkManager
# then unblocks the radio itself. openCal also switches it on before a scan.
NM_STATE="${ROOTFS_DIR}/var/lib/NetworkManager/NetworkManager.state"
mkdir -p "$(dirname "$NM_STATE")"
printf '[main]\nNetworkingEnabled=true\nWirelessEnabled=true\nWWANEnabled=true\n' > "$NM_STATE"
for f in "${ROOTFS_DIR}"/var/lib/systemd/rfkill/*:wlan; do
  [ -e "$f" ] && echo 0 > "$f"
done

# The image must hold no data, no key and no network password, and must
# have everything the wall needs. The build fails otherwise.
fail() { echo "openCal image check failed: $*" >&2; exit 1; }
[ ! -e "${ROOTFS_DIR}/var/lib/opencal" ] || fail "/var/lib/opencal is in the image"
[ -z "$(find "${ROOTFS_DIR}" -xdev -name secret.key -print -quit)" ] || fail "a secret.key is in the image"
[ -z "$(find "${ROOTFS_DIR}/etc/NetworkManager/system-connections" -type f -print -quit 2>/dev/null)" ] \
  || fail "a saved network is in the image"
grep -qx 'WirelessEnabled=true' "$NM_STATE" || fail "NetworkManager's Wi-Fi is switched off"
[ -x "${ROOTFS_DIR}/opt/opencal/current/venv/bin/opencal" ] || fail "openCal is missing"
INTERP=$(head -1 "${ROOTFS_DIR}/opt/opencal/current/venv/bin/opencal" | sed 's/^#!//')
# Checked inside the image: the venv's python3 links to /usr/bin/python3 there.
on_chroot <<<"test -x '${INTERP}' && '${INTERP}' -c 'import opencal.main'" \
  || fail "openCal's entry point names ${INTERP}, which won't load openCal in the image"
[ -x "${ROOTFS_DIR}/usr/bin/cage" ] || fail "cage is missing"
[ -x "${ROOTFS_DIR}/usr/bin/chromium" ] || fail "Chromium is missing"
[ -L "${ROOTFS_DIR}/etc/systemd/system/multi-user.target.wants/opencal.service" ] || fail "opencal.service is not enabled"
[ -L "${ROOTFS_DIR}/etc/systemd/system/multi-user.target.wants/opencal-kiosk.service" ] || fail "opencal-kiosk.service is not enabled"
echo "openCal image checks passed"
