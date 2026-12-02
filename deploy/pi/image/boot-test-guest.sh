#!/usr/bin/env bash
# Runs inside a COPY of the openCal image, in a chroot, for boot-test.sh only.
# It adds what QEMU needs and a reporter on the serial port. It never runs on
# a real image.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# QEMU's virt board needs Debian's generic arm64 kernel, not the Pi's.
apt-get update -q >/dev/null
apt-get install -y -q --no-install-recommends linux-image-arm64 initramfs-tools >/dev/null 2>&1 || true
KVER=$(basename "$(ls /boot/vmlinuz-*-arm64 | tail -1)" | sed 's/^vmlinuz-//')

# Raspberry Pi OS builds the initramfs with only the modules of the machine it
# runs on, which here is a container. QEMU's disk and screen are virtio, so
# they go in by name.
mkdir -p /etc/initramfs-tools/conf.d
echo MODULES=most > /etc/initramfs-tools/conf.d/opencal-test.conf
printf '%s\n' virtio_pci virtio_blk virtio_net virtio_gpu virtio_input ext4 >> /etc/initramfs-tools/modules
update-initramfs -c -k "$KVER" >/dev/null 2>&1 || update-initramfs -u -k "$KVER" >/dev/null

# A simulated Wi-Fi radio, so NetworkManager sees Wi-Fi as a Pi's would.
echo mac80211_hwsim > /etc/modules-load.d/opencal-test.conf
echo "options mac80211_hwsim radios=1" > /etc/modprobe.d/opencal-test.conf

# Reports openCal's state on the serial port every 10 seconds, as root, so
# the test can read it without SSH. It only reads.
cat > /usr/local/bin/opencal-test-report <<'PY'
#!/usr/bin/env python3
import json, os, stat, subprocess, time, urllib.request
def active(unit):
    return subprocess.run(["systemctl", "is-active", unit], capture_output=True, text=True).stdout.strip()
while True:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8000/api/network", timeout=5) as r:
            net = json.dumps(json.load(r))
    except Exception as e:
        net = "error " + type(e).__name__
    try:
        key = "%04o" % stat.S_IMODE(os.stat("/var/lib/opencal/secret.key").st_mode)
    except OSError:
        key = "none"
    line = f"OPENCAL-TEST server={active('opencal')} kiosk={active('opencal-kiosk')} key={key} network={net}"
    lines = [line]
    for unit in ("opencal", "opencal-kiosk"):
        if active(unit) != "active":
            log = subprocess.run(["journalctl", "-u", unit, "-n", "6", "-o", "cat", "--no-pager"],
                                 capture_output=True, text=True).stdout.strip().splitlines()
            lines += [f"OPENCAL-LOG {unit}: {l}" for l in log]
    with open("/dev/ttyAMA0", "w") as tty:
        tty.write("\n".join(lines) + "\n")
    time.sleep(10)
PY
chmod 0755 /usr/local/bin/opencal-test-report
cat > /etc/systemd/system/opencal-test-report.service <<'UNIT'
[Unit]
Description=openCal boot test reporter (test copy only)
After=opencal.service
[Service]
ExecStart=/usr/local/bin/opencal-test-report
[Install]
WantedBy=multi-user.target
UNIT
systemctl enable opencal-test-report.service
