#!/bin/bash -e
# Starts from the root file system stage2 (Raspberry Pi OS Lite) left.
if [ ! -d "${ROOTFS_DIR}" ]; then
  copy_previous
fi
