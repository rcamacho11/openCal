#!/usr/bin/env bash
# Boots a built openCal image in QEMU, the way a family would: power on and
# wait, with no keyboard and no SSH. Two boots:
#
#   no-network  no cable and no Wi-Fi set: the wall must open Connect to Wi-Fi
#   cable       a network cable: the Wi-Fi step must skip itself
#
# QEMU can't run the Pi's own kernel, so the test works on a copy of the image
# and adds only what the emulator needs: Debian's arm64 kernel and a
# simulated Wi-Fi radio (mac80211_hwsim). Everything openCal runs is the image
# as built. Screenshots and the serial log go to .build/boot-test/.
# Needs Docker and qemu-system-aarch64 on an arm64 Mac or Linux machine.
# Usage: boot-test.sh <opencal-<id>.img.xz> [seconds per boot]
set -euo pipefail

IMG_XZ=${1:?usage: boot-test.sh <image.img.xz> [seconds]}
LIMIT=${2:-240}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
OUT=$ROOT/.build/boot-test
mkdir -p "$OUT"
IMG_XZ=$(cd "$(dirname "$IMG_XZ")" && pwd)/$(basename "$IMG_XZ")

say() { echo "boot-test: $*" >&2; }

# A clone on APFS is instant; a plain copy of the sparse image can take minutes.
copy() { cp -c "$1" "$2" 2>/dev/null || cp "$1" "$2"; }

# ---------------------------------------------------------------- prepare

if [ "$OUT/clean.img" -nt "$IMG_XZ" ] && [ -f "$OUT/vmlinuz" ] && [ -f "$OUT/initrd.img" ]; then
  say "reusing the test copy prepared from this image"
else
say "preparing a test copy of the image"
rm -f "$OUT/clean.img"
docker run --rm --privileged --platform linux/arm64 \
  -v "$IMG_XZ":/in/image.img.xz:ro -v "$OUT":/out -v "$HERE/boot-test-guest.sh":/guest.sh:ro \
  debian:bookworm bash -euo pipefail -c '
    apt-get update -q >/dev/null
    apt-get install -y -q --no-install-recommends xz-utils fdisk mount e2fsprogs >/dev/null
    xz -dc /in/image.img.xz > /out/test.img
    # Room for the test kernel: grow the disk, the root partition and its file system.
    truncate -s +1G /out/test.img
    echo ", +" | sfdisk -q -N 2 /out/test.img
    # Partition nodes (loop0p2) never appear in a container, so each partition
    # gets its own loop device at its offset from the partition table.
    part() {  # part <n>: a loop device for partition n
      local start size
      read -r start size < <(sfdisk -d /out/test.img | awk -F"[=,]" -v p="test.img$1 " \
        "index(\$0, p) == length(\"/out/\") + 1 { gsub(/ /, \"\"); print \$2, \$4 }")
      losetup -f --show -o $((start * 512)) --sizelimit $((size * 512)) /out/test.img
    }
    BOOT=$(part 1)
    ROOTFS=$(part 2)
    e2fsck -fy "$ROOTFS" >/dev/null || true
    resize2fs "$ROOTFS" >/dev/null
    mkdir -p /mnt/root
    mount "$ROOTFS" /mnt/root
    mount "$BOOT" /mnt/root/boot/firmware
    mount --bind /dev /mnt/root/dev
    mount -t proc proc /mnt/root/proc
    mount -t sysfs sys /mnt/root/sys
    cp --remove-destination /etc/resolv.conf /mnt/root/etc/resolv.conf
    cp /guest.sh /mnt/root/tmp/guest.sh
    chroot /mnt/root bash /tmp/guest.sh
    cp /mnt/root/boot/vmlinuz-*-arm64 /out/vmlinuz
    cp /mnt/root/boot/initrd.img-*-arm64 /out/initrd.img
    rm /mnt/root/tmp/guest.sh
    umount /mnt/root/proc /mnt/root/sys /mnt/root/dev /mnt/root/boot/firmware /mnt/root
    losetup -D
  '
mv "$OUT/test.img" "$OUT/clean.img"
fi

# ------------------------------------------------------------------- boot

MON=$OUT/monitor.sock

shot() {  # shot <file.png>
  printf 'screendump %s -f png\n' "$1" | nc -U -w 2 "$MON" >/dev/null 2>&1 || true
}

boot() {  # boot <name> <qemu network args...>
  local name=$1; shift
  local log=$OUT/$name-serial.log
  copy "$OUT/clean.img" "$OUT/test.img"
  rm -f "$MON" "$log" "$OUT/$name"-*.png
  say "$name: power on"
  qemu-system-aarch64 -M virt -accel hvf -cpu host -smp 4 -m 2048 \
    -kernel "$OUT/vmlinuz" -initrd "$OUT/initrd.img" \
    -append "root=/dev/vda2 rw console=ttyAMA0 consoleblank=0" \
    -drive file="$OUT/test.img",format=raw,if=virtio \
    -device virtio-gpu-pci,xres=1280,yres=800 \
    -device virtio-keyboard-pci -device virtio-tablet-pci \
    -display none -serial file:"$log" -monitor unix:"$MON",server,nowait \
    "$@" &
  local qemu=$! start=$SECONDS seen=""
  while [ $((SECONDS - start)) -lt "$LIMIT" ]; do
    sleep 10
    shot "$OUT/$name-$((SECONDS - start))s.png"
    # The guest prints openCal's own view of itself to the serial port.
    seen=$(grep -a 'OPENCAL-TEST' "$log" | tail -1 || true)
    if grep -q 'kiosk=active' <<<"$seen" && grep -q 'network={' <<<"$seen"; then
      # Give Chromium time to draw the first screen.
      sleep 40
      shot "$OUT/$name-final.png"
      break
    fi
  done
  printf 'quit\n' | nc -U -w 2 "$MON" >/dev/null 2>&1 || true
  wait "$qemu" 2>/dev/null || true
  echo "${seen:-no report from the guest}"
}

result=0
check() {  # check <name> <line> <pattern> <what>
  if grep -q "$3" <<<"$2"; then say "$1: ok, $4"; else say "$1: FAILED, $4"; result=1; fi
}

line=$(boot no-network -nic none)
check no-network "$line" 'server=active' "the server started on its own"
check no-network "$line" 'kiosk=active' "the screen started on its own"
check no-network "$line" 'key=0600' "the wall made its own key, mode 0600"
check no-network "$line" '"wifi": true, "connected": null' "Wi-Fi is there and nothing is connected, so Connect to Wi-Fi opens"

line=$(boot cable -nic user,model=virtio-net-pci)
check cable "$line" 'kiosk=active' "the screen started on its own"
check cable "$line" '"connected": "ethernet"' "the cable is seen, so the Wi-Fi step skips itself"

say "screenshots: $OUT"
exit $result
