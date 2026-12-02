"""Waits until the openCal server answers GET /api/status, for up to N seconds.

Exit 0 once it answers 200, 1 if it never does. The kiosk runs this before
opening the screen, and install.sh after a restart.
Usage: wait-for-server.py [seconds]
"""

import sys
import time
import urllib.request

URL = "http://127.0.0.1:8000/api/status"


def main() -> int:
    wait = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    end = time.monotonic() + wait
    while time.monotonic() < end:
        try:
            with urllib.request.urlopen(URL, timeout=2) as r:
                if r.status == 200:
                    return 0
        except OSError:
            pass
        time.sleep(1)
    return 1


if __name__ == "__main__":
    sys.exit(main())
